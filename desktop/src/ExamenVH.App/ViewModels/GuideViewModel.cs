using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.Data;
using ExamenVH.Core.Domain;
using ExamenVH.Core.Rapports;

namespace ExamenVH.App.ViewModels;

public sealed record LienGuide(string Libelle, Type Page, bool Principal, MainViewModel Main)
{
    public IRelayCommand Aller => new RelayCommand(() => Main.PageCourante = Main.Pages.First(p => p.GetType() == Page));
}

/// <summary>Une étape du guide : état « fait », « a-faire », « attention » ou « sans-objet ».</summary>
public sealed record EtapeGuide(int N, string Titre, string Quoi, List<string> Comment, string Etat, string Info, List<LienGuide> Liens, bool Suivante)
{
    public static readonly Dictionary<string, string> Libelles = new() { ["fait"] = "Fait", ["a-faire"] = "À faire", ["attention"] = "À corriger", ["sans-objet"] = "Non concerné" };
    public string Statut => $"{Libelles[Etat]} · {Info}";
    public string Symbole => Etat switch { "fait" => "\uE73E", "attention" => "\uE7BA", "sans-objet" => "\uE738", _ => "\uEA3A" };
}

public sealed record QuestionGuide(string Question, string Reponse);

/// <summary>Guide pas à pas (Guide.tsx) : les 8 étapes pour préparer un examen blanc ; l'état de chaque étape se met à jour tout seul.</summary>
public partial class GuideViewModel(MainViewModel main) : PageViewModel
{
    public override string Titre => "Guide pas à pas";
    public override string Icone => "\uE82D";

    public ObservableCollection<EtapeGuide> Etapes { get; } = [];
    [ObservableProperty] private string _progression = "";
    [ObservableProperty] private int _faites;
    [ObservableProperty] private int _applicables = 1;
    [ObservableProperty] private string _suivante = "";
    [ObservableProperty] private string? _dernierDocument;
    private EtapeGuide? _prochaine;

    /// <summary>Questions fréquentes, adaptées à l'application installée (le site parlait du navigateur et de « Sauvegarder Projet »).</summary>
    public static readonly QuestionGuide[] Questions =
    [
        new("Où sont enregistrées mes données ?", "Sur cet ordinateur, dans le dossier C:\\examen\\Donnees (base de données), automatiquement. Des sauvegardes sont faites à l'ouverture, toutes les quelques minutes après une modification et à la fermeture, dans C:\\examen\\Sauvegardes ; l'écran « Sauvegardes » permet d'en faire une à tout moment, de la copier sur une clé USB et de la restaurer. Le fichier « Sauvegarder Projet » du site se reprend dans « Reprise du site »."),
        new("Que veut dire « bloquant » ?", "Un problème qui empêche la publication (élève sans salle, salle trop pleine, surveillant à deux endroits…). Un « avertissement » est à vérifier mais n'empêche pas de publier."),
        new("J'ai modifié un horaire après avoir publié.", "Le tableau de bord affiche un bandeau rouge. « Contrôle & publication » donne la liste des élèves et surveillants dont la convocation a changé : régénérez-les puis cliquez « Republier »."),
        new("À quoi sert le cadenas ?", "Une surveillance verrouillée n'est jamais modifiée par « Générer » ou « Rééquilibrer ». Utile pour une affectation décidée par la direction."),
        new("Mettre à jour l'application ?", "EXAMENVH vérifie au démarrage si une nouvelle version existe (Internet n'est utilisé que pour cela) et l'annonce par un bandeau ; l'écran « Mises à jour » l'installe. Les données sont conservées, et une sauvegarde est faite avant toute mise à niveau de la base."),
        new("Supprimer une session ?", "Sessions d'examen > « Supprimer » : toutes les données de la session sont effacées définitivement (après une double confirmation). Salles et enseignants sont conservés. Une sauvegarde est faite avant la suppression."),
        new("Changer les couleurs de l'application ?", "Menu « Apparence » : 7 thèmes (Classique, Tricolore, Djerba, Émeraude, Sable, Nuit, Contraste) et une couleur d'accent. Les documents imprimés ne changent pas."),
        new("Revenir en arrière ?", "L'écran « Versions » conserve des photographies complètes des données (une version est créée automatiquement à chaque validation et publication). Il permet de comparer deux versions et d'en restaurer une ; l'état actuel est toujours conservé avant."),
    ];

    private LienGuide L(string libelle, Type page, bool principal = false) => new(libelle, page, principal, main);

    public override void Refresh()
    {
        base.Refresh();
        Etapes.Clear();
        try { Construire(); }
        catch (Exception ex) { Erreur($"Les données de la session n'ont pas pu être lues : {ex.Message}"); }
    }

    private void Construire()
    {
        var etat = AppServices.Publication.Charger();
        var oraux = AppServices.Oraux.Charger();
        var c = etat.Contexte;
        var v = c.Session;
        bool Ok(string id) => (etat.Groupes.FirstOrDefault(g => g.Id == id)?.Problemes.Count ?? 0) == 0;
        int Nb(string id) => etat.Groupes.FirstOrDefault(g => g.Id == id)?.Problemes.Count ?? 0;
        var candidats = v.Eleves.Count(s => v.Epreuves.Any(e => Inscriptions.FenetresCandidat(s, e).Count > 0));
        var needs = Surveillance.Besoins(c).Where(n => !n.Volant).ToList();
        var covered = needs.Count(n => v.Planning.TryGetValue(n.Cle, out var nm) && !string.IsNullOrEmpty(nm));
        var placed = v.Distribution.Values.SelectMany(x => x).Distinct().Count();
        var oralTotal = oraux.Stage.Candidates.Count + (oraux.Eaf.Juries.Count > 0 ? OrauxExamen.CandidatsEaf(v.Eleves).Count : 0) + (oraux.Dnb.Dates.Count > 0 ? OrauxExamen.CandidatsDnb(v.Eleves).Count : 0);
        var oralPlaced = oraux.Stage.Passages.Select(p => p.CandidateId).Distinct().Count() + oraux.Eaf.Passages.Select(p => p.StudentId).Distinct().Count() + oraux.Dnb.Passages.Select(p => p.StudentId).Distinct().Count();
        var hasOrals = oralTotal > 0;
        var oralOk = new[] { "oral-stage", "oral-eaf", "oral-dnb", "oraux-examinateurs" }.All(Ok);
        var extra = string.IsNullOrEmpty(etat.Session.Extra) ? new System.Text.Json.Nodes.JsonObject() : System.Text.Json.Nodes.JsonNode.Parse(etat.Session.Extra) as System.Text.Json.Nodes.JsonObject ?? new();
        var docs = extra["documentsGeneratedAt"] as System.Text.Json.Nodes.JsonObject ?? new();
        bool Doc(string k) => docs[k] is { } n && Surveillance.Txt(n).Length > 0;
        var status = string.IsNullOrEmpty(etat.Session.Statut) ? StatutsSession.Brouillon : etat.Session.Statut;
        var libStatut = StatutsSession.Libelles.GetValueOrDefault(status, status);
        int nbEnseignants = c.Enseignants.Count, nbSalles = c.Salles.Count;

        var steps = new List<(int N, string Titre, string Quoi, List<string> Comment, string Etat, string Info, List<LienGuide> Liens)>
        {
            (1, "Choisir la session", "Une session = un examen blanc (DNB, bac ou EAF). Ses élèves, épreuves et plannings ne se mélangent pas avec ceux des autres.",
                ["Ouvrez la session à préparer, ou créez-en une.", "Passez la session « En préparation »."],
                status == StatutsSession.Brouillon ? "a-faire" : "fait", $"Session ouverte : {etat.Libelle} – {libStatut}", [L("Sessions", typeof(SessionsViewModel), true)]),
            (2, "Importer les élèves (par niveau) et les professeurs, créer les salles", "Un import par niveau (3e, Première, Terminale) : Nom, Prénom, Né(e) le, Classe, PAP, et les spécialités pour la Terminale. Professeurs : Civilité, Nom, Prénom, Discipline, Indisponibilités. Les salles se créent à la main.",
                ["Téléchargez le modèle Excel du niveau si besoin.", "Choisissez le fichier, vérifiez les colonnes proposées, puis l'aperçu.", "Créez les salles dans le menu Salles (nom, capacité, niveaux, type)."],
                v.Eleves.Count > 0 && nbEnseignants > 0 && nbSalles > 0 ? "fait" : "a-faire", $"{v.Eleves.Count} élève(s), {nbEnseignants} enseignant(s), {nbSalles} salle(s)",
                [L("Import élèves & professeurs", typeof(ImportViewModel), true), L("Salles", typeof(SallesViewModel)), L("Élèves", typeof(ElevesViewModel)), L("Enseignants", typeof(EnseignantsViewModel))]),
            (3, "Saisir les épreuves et les horaires", "Un écran par examen (Terminale, DNB, EAF) avec un modèle pré-rempli : date, heure, durée normale et tiers-temps, salle imposée éventuelle. Tout reste modifiable.",
                ["Choisissez l'examen, la date du premier jour, puis « Appliquer le modèle ».", "Ajustez les horaires si besoin. Le nom de l'établissement et le logo sont dans « Établissement & documents »."],
                v.Epreuves.Count == 0 ? "a-faire" : Ok("horaires") ? "fait" : "attention",
                v.Epreuves.Count > 0 ? $"{v.Epreuves.Count} épreuve(s){(Ok("horaires") ? "" : $" – {Nb("horaires")} incomplète(s)")}" : "Aucune épreuve",
                [L("Épreuves et horaires", typeof(EpreuvesViewModel), true), L("Établissement & documents", typeof(EtablissementViewModel))]),
            (4, "Répartir les élèves dans les salles", "Le logiciel place chaque élève en respectant la capacité des salles et les tiers-temps. Vous pouvez ensuite déplacer un élève à la main.",
                ["Cliquez « Répartition automatique » et lisez le résumé avant d'accepter.", "Si des élèves ne sont pas placés, le message explique pourquoi et quoi faire."],
                placed == 0 ? "a-faire" : Ok("affectation") && Ok("capacite") ? "fait" : "attention",
                $"{placed} élève(s) placé(s) sur {candidats} candidat(s){(Ok("capacite") ? "" : " – capacité dépassée")}", [L("Répartition dans les salles", typeof(RepartitionViewModel), true)]),
            (5, "Affecter les surveillants", "Le logiciel propose les surveillances en tenant compte des disponibilités, et répartit la charge équitablement. Rien n'est appliqué sans votre accord.",
                ["Saisissez d'abord les indisponibilités connues.", "Cliquez « Générer les surveillances », vérifiez, puis « Appliquer ».", "Une affectation à garder absolument ? Verrouillez-la (cadenas) dans la grille par salle."],
                needs.Count == 0 ? "a-faire" : covered == needs.Count && Ok("enseignants-simultanes") && Ok("disponibilites") ? "fait" : covered > 0 ? "attention" : "a-faire",
                needs.Count > 0 ? $"{covered} poste(s) pourvu(s) sur {needs.Count}" : "Faites d'abord la répartition",
                [L("Surveillances : génération", typeof(SurveillancesViewModel), true), L("Grille par salle", typeof(GrillesViewModel))]),
            (6, "Organiser les oraux (stage, EAF, DNB)", "Oral de stage (liste importée, 2 jurés selon les emplois du temps Pronote), oral de français (examinateurs de français, accueil / préparation / passage), oral du DNB (groupes de 4, langue de présentation).",
                ["Choisissez l'oral, renseignez dates, horaires, salles et jurys.", "Cliquez « Calculer », vérifiez, puis « Appliquer ». Tout reste modifiable à la main."],
                !hasOrals ? "sans-objet" : oralPlaced >= oralTotal && oralOk ? "fait" : "attention",
                hasOrals ? $"{oralPlaced} passage(s) planifié(s) sur {oralTotal}" : "Pas d'oral dans cette session", [L("Oraux", typeof(OrauxViewModel), true)]),
            (7, "Imprimer les documents", "Convocations des élèves et des surveillants, listes d'émargement, plans et affiches de salle.",
                ["Générez les convocations élèves, puis celles des surveillants.", "Les documents du secrétariat (émargements, listes de portes, pochettes) sont dans « Documents du secrétariat »."],
                Doc("convocations-eleves") && Doc("convocations-surveillants") ? (Ok("documents") ? "fait" : "attention") : "a-faire",
                Doc("convocations-eleves") ? $"Dernière génération : {Pilotage.DateHeure(docs.Select(kv => Surveillance.Txt(kv.Value)).Order(StringComparer.Ordinal).Last())}{(Ok("documents") ? "" : " – à refaire (planning modifié)")}" : "Pas encore générés",
                [L("Convocations élèves", typeof(ConvocationsElevesViewModel), true), L("Convocations surveillants", typeof(ConvocationsEnseignantsViewModel)), L("Secrétariat", typeof(SecretariatViewModel))]),
            (8, "Contrôler et publier", "Le contrôle vérifie tout automatiquement. La publication n'est possible que lorsqu'il n'y a plus de problème bloquant.",
                ["Corrigez les problèmes en rouge (chaque ligne dit quoi faire).", "Cliquez « Valider », puis « Publier ».", "Après une modification, l'application liste les convocations à refaire."],
                status is StatutsSession.Publie or StatutsSession.Termine or StatutsSession.Archive ? (Ok("documents") ? "fait" : "attention") : "a-faire",
                $"Statut : {libStatut}", [L("Contrôle & publication", typeof(PublicationViewModel), true)]),
        };
        var next = steps.FirstOrDefault(s => s.Etat is not "fait" and not "sans-objet");
        foreach (var s in steps) Etapes.Add(new EtapeGuide(s.N, s.Titre, s.Quoi, s.Comment, s.Etat, s.Info, s.Liens, s.N == next.N && next.Titre is not null));
        var applicable = Etapes.Where(s => s.Etat != "sans-objet").ToList();
        Faites = applicable.Count(s => s.Etat == "fait");
        Applicables = Math.Max(1, applicable.Count);
        Progression = $"{Faites} étape(s) terminée(s) sur {applicable.Count}";
        _prochaine = Etapes.FirstOrDefault(s => s.Suivante);
        Suivante = _prochaine is null ? "" : $"Étape suivante : {_prochaine.Titre}";
    }

    [RelayCommand] private void EtapeSuivante() => _prochaine?.Liens[0].Aller.Execute(null);

    /// <summary>Guide imprimable (le site utilisait l'impression du navigateur).</summary>
    [RelayCommand]
    private void Imprimer()
    {
        try
        {
            var ctx = AppServices.DocumentsSession.Charger();
            var lignes = Etapes.Select(s => (IReadOnlyList<string>)[$"{s.N}", s.Titre, s.Statut, $"{s.Quoi}\n• {string.Join("\n• ", s.Comment)}"]).ToList();
            var faq = Questions.Select(q => (IReadOnlyList<string>)["", q.Question, "", q.Reponse]).ToList();
            var f = Documents.Enregistrer("Guide pas à pas", "Guide_pas_a_pas.pdf", Documents.FiltrePdf,
                chemin => Pdf.TableauSimple(chemin, ctx.Entete, "Guide pas à pas", ["N°", "Étape", "État", "Ce qu'il faut faire"],
                    [new SectionPdf("Les 8 étapes", lignes), new SectionPdf("Questions fréquentes", faq)], paysage: true, sousTitre: Progression,
                    largeurs: [12, 70, 60, null]));
            if (f is null) return;
            DernierDocument = f;
            Info($"Document enregistré : {f}");
        }
        catch (Exception ex) { Erreur($"Le document n'a pas pu être produit : {ex.Message}"); }
    }

    [RelayCommand] private void OuvrirDocument() => Documents.Ouvrir(DernierDocument);
}
