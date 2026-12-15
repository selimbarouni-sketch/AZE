using System.Text.Json.Nodes;
using ExamenVH.Core.Services;

namespace ExamenVH.Core.EnLigne;

/// <summary>Chiffrement local du jeton de connexion (DPAPI sous Windows).</summary>
public interface IProtecteur
{
    string Proteger(string texte);
    string Deproteger(string texte);
}

/// <summary>
/// Synchronisation en ligne de l'application Windows : configuration du projet, compte (un seul),
/// moteur de synchronisation branché sur la base locale. Le mot de passe n'est jamais enregistré :
/// seul le jeton de renouvellement, chiffré pour l'utilisateur Windows, est conservé.
/// </summary>
public sealed class SynchroEnLigne : IHoteSynchro
{
    public const string CleConfig = "enLigne.config";
    public const string CleEmail = "enLigne.email";
    public const string CleUid = "enLigne.uid";
    public const string CleJeton = "enLigne.jeton";
    public const string CleBase = "enLigne.base";

    private readonly Database _database;
    private readonly Referentiel _referentiel;
    private readonly Settings _settings;
    private readonly Journal _journal;
    private readonly IProtecteur _protecteur;
    private readonly HttpClient _http;
    private readonly string _appareil;
    private readonly string? _emulateur;
    private DateTime _derniereSauvegarde = DateTime.MinValue;
    private CompteEnLigne? _compte;
    private string? _jetonEnregistre;

    public MoteurSynchro? Moteur { get; private set; }
    public event Action<EtatSynchro>? EtatChange;
    /// <summary>Des données ont été reçues et enregistrées (rafraîchir les écrans).</summary>
    public event Action? DonneesRecues;

    public SynchroEnLigne(Database database, Referentiel referentiel, Settings settings, Journal journal, IProtecteur protecteur,
        HttpClient? http = null, string appareil = "application Windows", string? emulateur = null)
    {
        _database = database; _referentiel = referentiel; _settings = settings; _journal = journal; _protecteur = protecteur;
        _http = http ?? new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
        _appareil = appareil; _emulateur = emulateur;
    }

    public ConfigEnLigne? Config
    {
        get
        {
            var c = ConfigEnLigne.Depuis(_settings.Get(CleConfig)) ?? ConfigEnLigne.ProjetEnLigne;
            return c is null ? null : c with { Emulateur = _emulateur };
        }
    }

    public string? Email => _compte?.Email ?? (_settings.Get(CleEmail) is { Length: > 0 } e ? e : null);
    public bool Connecte => Moteur is not null;
    public EtatSynchro? Etat => Moteur?.Etat;

    /// <summary>Enregistre la configuration collée (bloc firebaseConfig) ; déconnecte si le projet change.</summary>
    public ConfigEnLigne EnregistrerConfig(string texte)
    {
        var c = ConfigEnLigne.Lire(texte);
        if (Config is { } ancien && ancien.ProjectId != c.ProjectId) Deconnecter();
        _settings.Set(CleConfig, c.Serialiser());
        _journal.Add("Synchronisation en ligne", "Configuration", $"Projet {c.ProjectId}");
        return c;
    }

    /// <summary>Reprend la connexion enregistrée au démarrage (sans réseau : rien n'est contacté ici).</summary>
    public bool Reprendre()
    {
        if (Config is not { } c) return false;
        var jeton = _settings.Get(CleJeton);
        var uid = _settings.Get(CleUid);
        if (jeton.Length == 0 || uid.Length == 0) return false;
        string clair;
        try { clair = _protecteur.Deproteger(jeton); }
        catch { return false; } // jeton d'un autre utilisateur Windows : se reconnecter
        _compte = new CompteEnLigne(c, _http);
        _compte.Reprendre(uid, _settings.Get(CleEmail), clair);
        _jetonEnregistre = clair;
        Demarrer(c, uid);
        return true;
    }

    public async Task SeConnecterAsync(string email, string motDePasse, CancellationToken ct = default)
    {
        if (Config is not { } c) throw new ErreurEnLigne("Collez d'abord la configuration du projet en ligne.");
        var compte = new CompteEnLigne(c, _http);
        await compte.SeConnecterAsync(email, motDePasse, ct);
        _compte = compte;
        _settings.Set(CleEmail, compte.Email ?? email.Trim());
        _settings.Set(CleUid, compte.Uid!);
        _settings.Set(CleJeton, _protecteur.Proteger(compte.JetonRenouvellement!));
        _jetonEnregistre = compte.JetonRenouvellement;
        _journal.Add("Synchronisation en ligne", "Connexion", compte.Email ?? "");
        Demarrer(c, compte.Uid!);
    }

    public void Deconnecter()
    {
        Moteur = null;
        _compte?.Deconnecter();
        _compte = null;
        _settings.Set(CleJeton, "");
        _settings.Set(CleUid, "");
        _journal.Add("Synchronisation en ligne", "Déconnexion", "Les données restent sur ce poste.");
        EtatChange?.Invoke(new EtatSynchro(PhaseSynchro.Inactive, 0, [], null, null, []));
    }

    private void Demarrer(ConfigEnLigne c, string uid)
    {
        var m = new MoteurSynchro(new FirestoreRest(c, _compte!, _http), this, uid, _appareil);
        m.EtatChange += e =>
        {
            // Jeton à jour (Firebase le renouvelle parfois)
            if (_compte?.JetonRenouvellement is { } j && j != _jetonEnregistre)
            {
                _settings.Set(CleJeton, _protecteur.Proteger(j));
                _jetonEnregistre = j;
            }
            EtatChange?.Invoke(e);
        };
        Moteur = m;
    }

    public Task<EtatSynchro> SynchroniserAsync(bool complet = false, CancellationToken ct = default) =>
        Moteur?.SynchroniserAsync(complet, ct) ?? Task.FromResult(new EtatSynchro(PhaseSynchro.Inactive, 0, [], null, null, []));

    // ------------------------------------------------------------------ IHoteSynchro

    public JsonObject Exporter() => WebProject.Export(_referentiel.Lire());

    public void Remplacer(JsonObject projet, IReadOnlyCollection<string> parties)
    {
        var p = WebProject.Import(projet, _database.Maintenant);
        // Sauvegarde de sécurité avant la première réception de chaque heure
        var sauver = DateTime.Now - _derniereSauvegarde > TimeSpan.FromHours(1);
        if (sauver) _derniereSauvegarde = DateTime.Now;
        _referentiel.RemplacerDepuisSynchro(p, "Reçu : " + string.Join(", ", parties.Select(Parties.Libelle)), sauver);
        DonneesRecues?.Invoke();
    }

    /// <summary>Indique si une saisie non enregistrée est en cours à l'écran (fourni par l'application).</summary>
    public Func<bool> SaisieEnCours { get; set; } = () => false;
    public bool PeutSynchroniser => !SaisieEnCours();

    public BaseSynchro? ChargerBase() => MoteurSynchro.LireBase(_settings.Get(CleBase));
    public void EnregistrerBase(BaseSynchro b) => _settings.Set(CleBase, MoteurSynchro.SerialiserBase(b));
}
