using ExamenVH.Core;
using ExamenVH.Core.Data;
using ExamenVH.Core.Services;
using Microsoft.Data.Sqlite;

namespace ExamenVH.Core.Tests;

public class DossiersTests
{
    [Fact]
    public void Cree_le_dossier_examen_et_tous_les_sous_dossiers()
    {
        using var env = new TestEnv(open: false);
        var created = env.Folders.EnsureCreated();
        Assert.Contains(env.Folders.Root, created);
        foreach (var s in ExamFolders.SubFolders) Assert.True(Directory.Exists(Path.Combine(env.Folders.Root, s)), s);
        Assert.Empty(env.Folders.EnsureCreated()); // deuxième appel : rien à créer
    }

    [Fact]
    public void Dossier_par_defaut_C_examen()
    {
        if (!OperatingSystem.IsWindows()) return;
        Assert.Equal(@"C:\examen", new ExamFolders().Root);
    }
}

public class BaseTests
{
    [Fact]
    public void Premiere_ouverture_cree_la_base_et_l_etablissement()
    {
        using var env = new TestEnv(open: false);
        var r = env.Db.Open(env.Backups);
        Assert.True(r.Creee);
        Assert.Null(r.SauvegardeAvantMiseANiveau);
        Assert.True(File.Exists(env.Folders.DatabasePath));
        using var db = env.Db.CreateContext();
        var e = Assert.Single(db.Etablissements);
        Assert.Equal("2026-2027", e.AnneeScolaire);
        Assert.Equal("LFI Victor Hugo – Djerba", e.Nom);
    }

    [Fact]
    public void Reouverture_sans_nouvelle_table_ne_sauvegarde_pas()
    {
        using var env = new TestEnv();
        var r = env.Db.Open(env.Backups);
        Assert.False(r.Creee);
        Assert.Empty(r.MigrationsAppliquees);
        Assert.Empty(env.Backups.List());
    }

    [Fact]
    public void Base_ancienne_est_sauvegardee_avant_mise_a_niveau()
    {
        using var env = new TestEnv(open: false);
        env.Folders.EnsureCreated();
        using (var cn = new SqliteConnection($"Data Source={env.Folders.DatabasePath};Pooling=False"))
        {
            cn.Open();
            using var cmd = cn.CreateCommand();
            cmd.CommandText = "CREATE TABLE ancienne(x INTEGER); INSERT INTO ancienne VALUES (42);";
            cmd.ExecuteNonQuery();
        }
        var r = env.Db.Open(env.Backups);
        Assert.NotEmpty(r.MigrationsAppliquees);
        Assert.NotNull(r.SauvegardeAvantMiseANiveau);
        var b = Assert.Single(env.Backups.List());
        Assert.Equal("Avant mise à niveau", b.Motif);
        using var check = new SqliteConnection($"Data Source={b.Chemin};Pooling=False");
        check.Open();
        using var c = check.CreateCommand();
        c.CommandText = "SELECT x FROM ancienne";
        Assert.Equal(42L, c.ExecuteScalar());
    }

    [Fact]
    public void Base_endommagee_est_refusee_avec_un_message_clair()
    {
        using var env = new TestEnv(open: false);
        env.Folders.EnsureCreated();
        File.WriteAllBytes(env.Folders.DatabasePath, Enumerable.Repeat((byte)7, 8192).ToArray());
        var ex = Assert.ThrowsAny<Exception>(() => env.Db.Open(env.Backups));
        Assert.True(ex is InvalidDataException or SqliteException);
    }
}

public class JournalTests
{
    [Fact]
    public void Chaque_modification_de_l_etablissement_est_journalisee_avec_avant_et_apres()
    {
        using var env = new TestEnv();
        var modifs = 0;
        env.Db.Modifiee += () => modifs++;
        env.Now = env.Now.AddMinutes(5);
        using (var db = env.Db.CreateContext())
        {
            var e = db.Etablissements.Single();
            e.NomChef = "Dupont";
            e.SignerTousLesDocuments = false;
            e.Logo = [1, 2, 3];
            db.SaveChanges();
        }
        Assert.Equal(1, modifs);
        var j = new Journal(env.Db).Search().First();
        Assert.Equal("Modification", j.Action);
        Assert.Equal("Établissement", j.Objet);
        Assert.Contains("NomChef : (vide) → Dupont", j.Details);
        Assert.Contains("SignerTousLesDocuments : oui → non", j.Details);
        Assert.Contains("Logo : image remplacée", j.Details);
        Assert.Equal(env.Now, j.Horodatage);
    }

    [Fact]
    public void Enregistrer_sans_changement_reel_n_ecrit_rien()
    {
        using var env = new TestEnv();
        var avant = new Journal(env.Db).Search().Count;
        using (var db = env.Db.CreateContext())
        {
            var e = db.Etablissements.Single();
            e.Nom = e.Nom;
            db.SaveChanges();
        }
        Assert.Equal(avant, new Journal(env.Db).Search().Count);
    }

    [Fact]
    public void Recherche_par_texte_et_par_periode_et_export_csv()
    {
        using var env = new TestEnv();
        var journal = new Journal(env.Db);
        journal.Add("Sauvegarde", "Sauvegarde manuelle", "fichier \"a\".db");
        env.Now = env.Now.AddDays(3);
        journal.Add("Mise à jour", "Version 0.2.0");
        Assert.Single(journal.Search("manuelle"));
        Assert.Single(journal.Search(du: env.Now));
        Assert.Equal(2, journal.Search(du: env.Now.AddDays(-3), au: env.Now).Count(j => j.Action is "Sauvegarde" or "Mise à jour"));
        var csv = Journal.ToCsv(journal.Search("manuelle"));
        Assert.StartsWith("Date;Heure;Action;Objet;Détails", csv);
        Assert.Contains("\"fichier \"\"a\"\".db\"", csv);
        Assert.Contains("11/12/2026;09:00:00", csv);
    }
}

public class SauvegardesTests
{
    private static void SetNomChef(TestEnv env, string nom)
    {
        using var db = env.Db.CreateContext();
        db.Etablissements.Single().NomChef = nom;
        db.SaveChanges();
    }

    private static string NomChef(TestEnv env)
    {
        using var db = env.Db.CreateContext();
        return db.Etablissements.Single().NomChef;
    }

    [Fact]
    public void Sauvegarde_horodatee_lisible_et_verifiee()
    {
        using var env = new TestEnv();
        var path = env.Backups.Create("Sauvegarde manuelle");
        Assert.Equal("2026-12-11 09-00-00 - Sauvegarde manuelle.db", Path.GetFileName(path));
        Assert.Equal(env.Folders.BackupDir, Path.GetDirectoryName(path));
        Assert.Equal("ok", Backups.IntegrityCheck(path));
        var b = Assert.Single(env.Backups.List());
        Assert.Equal(new DateTime(2026, 12, 11, 9, 0, 0), b.Date);
        Assert.Equal("Sauvegarde manuelle", b.Motif);
    }

    [Fact]
    public void Deux_sauvegardes_dans_la_meme_seconde_ne_s_ecrasent_pas()
    {
        using var env = new TestEnv();
        var a = env.Backups.Create("Auto");
        var b = env.Backups.Create("Auto");
        Assert.NotEqual(a, b);
        Assert.Equal(2, env.Backups.List().Count);
    }

    [Fact]
    public void Motif_avec_caracteres_interdits_dans_un_nom_de_fichier()
    {
        using var env = new TestEnv();
        var p = env.Backups.Create("Avant : publication <DNB>?");
        Assert.True(File.Exists(p));
        Assert.DoesNotContain(':', Path.GetFileName(p));
    }

    [Fact]
    public void Restauration_revient_a_l_etat_sauvegarde_et_garde_l_etat_actuel()
    {
        using var env = new TestEnv();
        SetNomChef(env, "Ancien");
        var b = env.Backups.Create("Avant changement");
        env.Now = env.Now.AddMinutes(1);
        SetNomChef(env, "Nouveau");
        env.Now = env.Now.AddMinutes(1);
        var safety = env.Backups.Restore(b);
        Assert.Equal("Ancien", NomChef(env));
        Assert.Contains("Avant restauration", safety);
        // la sauvegarde de sécurité contient bien l'état d'avant
        env.Backups.Restore(safety);
        Assert.Equal("Nouveau", NomChef(env));
    }

    [Fact]
    public void Restauration_refuse_un_fichier_endommage()
    {
        using var env = new TestEnv();
        var bad = Path.Combine(env.Folders.BackupDir, "2026-12-01 10-00-00 - abime.db");
        File.WriteAllBytes(bad, Enumerable.Repeat((byte)9, 8192).ToArray());
        SetNomChef(env, "Intact");
        Assert.ThrowsAny<Exception>(() => env.Backups.Restore(bad));
        Assert.Equal("Intact", NomChef(env));
    }

    [Fact]
    public void Rotation_garde_les_recentes_le_minimum_et_une_par_mois()
    {
        using var env = new TestEnv();
        var start = new DateTime(2026, 9, 1, 8, 0, 0);
        for (var i = 0; i < 100; i++) { env.Now = start.AddDays(i); env.Backups.Create("Auto"); }
        // dernière : 9 décembre 2026
        var removed = env.Backups.Prune(joursConservation: 30, minimum: 10);
        var left = env.Backups.List();
        Assert.NotEmpty(removed);
        Assert.Equal(100, left.Count + removed.Count);
        Assert.All(left.Where(b => b.Date < env.Now.AddDays(-30)), b =>
            Assert.Equal(b.Date, left.Where(x => x.Date.Month == b.Date.Month && x.Date.Year == b.Date.Year).Max(x => x.Date)));
        Assert.Contains(left, b => b.Date.Month == 9);
        Assert.Contains(left, b => b.Date.Month == 10);
        Assert.True(left.Count(b => b.Date >= env.Now.AddDays(-30)) >= 30);
    }

    [Fact]
    public void Copie_sur_cle_usb_sans_recopier_ce_qui_y_est_deja()
    {
        using var env = new TestEnv();
        env.Backups.Create("A");
        env.Now = env.Now.AddMinutes(1);
        env.Backups.Create("B");
        var usb = Path.Combine(env.Root, "E");
        Directory.CreateDirectory(usb);
        Assert.Equal(2, env.Backups.CopyTo(usb));
        Assert.Equal(0, env.Backups.CopyTo(usb));
        env.Now = env.Now.AddMinutes(1);
        env.Backups.Create("C");
        Assert.Equal(1, env.Backups.CopyTo(usb));
        Assert.Equal(3, env.Backups.List(Path.Combine(usb, Backups.ExternalFolderName)).Count);
    }
}

public class SauvegardeAutomatiqueTests
{
    private static readonly DateTime T0 = new(2026, 12, 11, 9, 0, 0);

    [Fact]
    public void Rien_a_sauvegarder_sans_modification()
    {
        var p = new AutoBackupPolicy();
        Assert.False(p.Doit(T0.AddHours(5)));
    }

    [Fact]
    public void Sauvegarde_deux_minutes_apres_la_derniere_modification()
    {
        var p = new AutoBackupPolicy();
        p.Modification(T0);
        Assert.False(p.Doit(T0.AddSeconds(90)));
        p.Modification(T0.AddSeconds(90));
        Assert.False(p.Doit(T0.AddSeconds(200)));
        Assert.True(p.Doit(T0.AddSeconds(211)));
        p.Sauvegarde();
        Assert.False(p.Doit(T0.AddHours(1)));
    }

    [Fact]
    public void Travail_continu_sauvegarde_au_plus_tard_toutes_les_15_minutes()
    {
        var p = new AutoBackupPolicy();
        for (var s = 0; s < 15 * 60; s += 30) { p.Modification(T0.AddSeconds(s)); Assert.False(p.Doit(T0.AddSeconds(s))); }
        p.Modification(T0.AddMinutes(15));
        Assert.True(p.Doit(T0.AddMinutes(15)));
    }
}

public class VersionsTests
{
    [Fact]
    public void Creer_puis_restaurer_une_version()
    {
        using var env = new TestEnv();
        var versions = new Versions(env.Db);
        using (var db = env.Db.CreateContext()) { db.Etablissements.Single().NomChef = "Version 1"; db.SaveChanges(); }
        var v1 = versions.Create("Avant publication");
        env.Now = env.Now.AddHours(1);
        using (var db = env.Db.CreateContext()) { var e = db.Etablissements.Single(); e.NomChef = "Version 2"; e.Ville = "Tunis"; db.SaveChanges(); }

        versions.Restore(v1.Id);

        using (var db = env.Db.CreateContext())
        {
            var e = db.Etablissements.Single();
            Assert.Equal("Version 1", e.NomChef);
            Assert.Equal("Djerba", e.Ville);
        }
        var list = versions.List();
        Assert.Equal(2, list.Count);
        Assert.StartsWith("Avant restauration", list[0].Libelle);
        var journal = new Journal(env.Db).Search();
        Assert.Contains(journal, j => j.Action == "Restauration" && j.Objet == "Avant publication");
        Assert.Contains(journal, j => j.Action == "Modification" && j.Details.Contains("NomChef : Version 2 → Version 1"));

        // revenir sur la restauration
        versions.Restore(list[0].Id);
        using (var db = env.Db.CreateContext()) Assert.Equal("Version 2", db.Etablissements.Single().NomChef);
    }

    [Fact]
    public void Supprimer_une_version()
    {
        using var env = new TestEnv();
        var versions = new Versions(env.Db);
        var v = versions.Create("  ");
        Assert.Equal("Version sans nom", v.Libelle);
        versions.Delete(v.Id);
        Assert.Empty(versions.List());
        Assert.Throws<KeyNotFoundException>(() => versions.Restore(v.Id));
    }
}

public class ReglagesTests
{
    [Fact]
    public void Reglages_par_defaut_puis_modifies()
    {
        using var env = new TestEnv();
        var s = new Settings(env.Db);
        Assert.Equal(30, s.GetInt(Settings.JoursConservation, 30));
        Assert.True(s.GetBool(Settings.ProposerCopieUsb, true));
        s.Set(Settings.JoursConservation, "60");
        s.Set(Settings.ProposerCopieUsb, "False");
        Assert.Equal(60, s.GetInt(Settings.JoursConservation, 30));
        Assert.False(s.GetBool(Settings.ProposerCopieUsb, true));
    }

    [Fact]
    public void Annee_scolaire_change_en_septembre()
    {
        Assert.Equal("2025-2026", Etablissement.AnneeScolaireAu(new DateTime(2026, 8, 31)));
        Assert.Equal("2026-2027", Etablissement.AnneeScolaireAu(new DateTime(2026, 9, 1)));
    }
}
