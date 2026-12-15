using System.Text.Json;
using System.Text.Json.Nodes;

namespace ExamenVH.Core.EnLigne;

/// <summary>En-tête d'une partie sur le serveur.</summary>
public sealed record Entete(string Id, long Rev, string Hash, int N, bool Supprimee, string? Appareil, DateTimeOffset? MiseAJour);

public sealed record ResultatEcriture(bool Ok, long Rev, Entete? Actuel);

/// <summary>Accès au serveur (Firestore REST ; serveur en mémoire pour les tests).</summary>
public interface IServeurSynchro
{
    Task<IReadOnlyList<Entete>> ListerAsync(CancellationToken ct = default);
    /// <summary>Parties modifiées depuis cet instant (horloge du serveur). null : non pris en charge, tout relire.</summary>
    Task<IReadOnlyList<Entete>?> ChangementsDepuisAsync(DateTimeOffset depuis, CancellationToken ct = default);
    Task<string?> LireAsync(Entete e, CancellationToken ct = default);
    /// <summary>Écrit si la révision serveur vaut encore baseRev (0 : n'existe pas). json null : suppression.</summary>
    Task<ResultatEcriture> EcrireAsync(string id, long baseRev, string? json, string hash, string appareil, CancellationToken ct = default);
}

/// <summary>Dernière version commune avec le serveur, par partie.</summary>
public sealed class BaseSynchro
{
    public string Proprietaire { get; set; } = "";
    public Dictionary<string, EntreeBase> Parties { get; set; } = [];
    public DateTimeOffset? Curseur { get; set; }
}

/// <summary>Rev/Hash : version du serveur ; Local : empreinte de cette version telle qu'enregistrée sur ce poste.</summary>
public sealed class EntreeBase
{
    public long Rev { get; set; }
    public string Hash { get; set; } = "";
    public string? Local { get; set; }
    public string Reference => Local ?? Hash;
}

public sealed record Conflit(string Id, string Libelle, Entete? Serveur);

/// <summary>EnPause : une saisie non enregistrée est en cours sur ce poste (synchronisation après l'enregistrement).</summary>
public enum PhaseSynchro { Inactive, HorsLigne, Synchronisation, AJour, Conflit, Erreur, EnPause }

public sealed record EtatSynchro(PhaseSynchro Phase, int EnAttente, IReadOnlyList<Conflit> Conflits, DateTime? Derniere, string? Erreur, IReadOnlyList<string> Recues);

/// <summary>Poste : lecture et remplacement des données, mémoire de la base de synchronisation.</summary>
public interface IHoteSynchro
{
    /// <summary>Projet complet au format du site.</summary>
    JsonObject Exporter();
    /// <summary>Remplace les données par ce projet (parties reçues du serveur).</summary>
    void Remplacer(JsonObject projet, IReadOnlyCollection<string> parties);
    BaseSynchro? ChargerBase();
    void EnregistrerBase(BaseSynchro b);
    /// <summary>Faux tant qu'une saisie non enregistrée est en cours (rien n'est reçu ni envoyé).</summary>
    bool PeutSynchroniser => true;
}

/// <summary>
/// Synchronisation « travailler hors ligne puis synchroniser », même protocole que le site
/// (src/cloud/engine.ts) : envoi des parties modifiées avec contrôle de révision, réception des
/// parties modifiées ailleurs, conflit quand une même partie a changé des deux côtés.
/// Le journal n'est pas synchronisé par l'application Windows (elle a son propre journal détaillé).
/// </summary>
public sealed class MoteurSynchro
{
    private readonly IServeurSynchro _serveur;
    private readonly IHoteSynchro _hote;
    private readonly string _appareil;
    private readonly BaseSynchro _base;
    private readonly Dictionary<string, Entete> _entetes = [];
    private readonly Dictionary<string, Conflit> _conflits = [];
    private readonly SemaphoreSlim _verrou = new(1, 1);
    private bool _toutRelire = true;
    private DateTime _derniereLectureComplete = DateTime.MinValue;

    public EtatSynchro Etat { get; private set; } = new(PhaseSynchro.Inactive, 0, [], null, null, []);
    public event Action<EtatSynchro>? EtatChange;

    public MoteurSynchro(IServeurSynchro serveur, IHoteSynchro hote, string proprietaire, string appareil)
    {
        _serveur = serveur; _hote = hote; _appareil = appareil;
        var b = hote.ChargerBase();
        _base = b is not null && b.Proprietaire == proprietaire ? b : new BaseSynchro { Proprietaire = proprietaire };
    }

    private static bool Suivie(string id) => id != Parties.Journal;

    /// <summary>Un passage complet. complet : relit toute la liste du serveur (sinon : seulement ce qui a changé).</summary>
    public async Task<EtatSynchro> SynchroniserAsync(bool complet = false, CancellationToken ct = default)
    {
        await _verrou.WaitAsync(ct);
        try
        {
            if (complet) _toutRelire = true;
            await CycleAsync(ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or ErreurEnLigne { HorsLigne: true })
        {
            Publier(PhaseSynchro.HorsLigne, erreur: null);
        }
        catch (Exception ex)
        {
            Publier(PhaseSynchro.Erreur, erreur: ex.Message);
        }
        finally { _verrou.Release(); }
        return Etat;
    }

    public async Task GarderLocaleAsync(string id, CancellationToken ct = default)
    {
        await _verrou.WaitAsync(ct);
        try
        {
            if (!_conflits.Remove(id, out var c)) return;
            _base.Parties[id] = new EntreeBase { Rev = c.Serveur?.Rev ?? 0, Hash = c.Serveur?.Hash ?? "", Local = "" };
            _hote.EnregistrerBase(_base);
        }
        finally { _verrou.Release(); }
        await SynchroniserAsync(ct: ct);
    }

    public async Task PrendreServeurAsync(string id, CancellationToken ct = default)
    {
        await _verrou.WaitAsync(ct);
        try
        {
            if (!_conflits.TryGetValue(id, out var c)) return;
            var h = c.Serveur;
            string? json = null;
            if (h is { Supprimee: false })
            {
                json = await _serveur.LireAsync(h, ct);
                if (json is null) return; // a encore changé : nouvelle comparaison au prochain passage
            }
            var apres = Appliquer(new Dictionary<string, string?> { [id] = json });
            _base.Parties[id] = new EntreeBase { Rev = h?.Rev ?? 0, Hash = h is { Supprimee: false } ? h.Hash : Parties.Supprimee, Local = Empreinte(apres, id) };
            _conflits.Remove(id);
            _hote.EnregistrerBase(_base);
        }
        finally { _verrou.Release(); }
        await SynchroniserAsync(ct: ct);
    }

    private static string Empreinte(Dictionary<string, string> local, string id) =>
        local.TryGetValue(id, out var j) ? Parties.Empreinte(j) : Parties.Supprimee;

    private Dictionary<string, string> Local() => Parties.Decouper(_hote.Exporter());

    private Dictionary<string, string> Appliquer(Dictionary<string, string?> recues)
    {
        var projet = Parties.Appliquer(_hote.Exporter(), recues);
        _hote.Remplacer(projet, recues.Keys.ToList());
        return Local();
    }

    private async Task CycleAsync(CancellationToken ct)
    {
        if (!_hote.PeutSynchroniser) { Publier(PhaseSynchro.EnPause, null); return; }
        Publier(PhaseSynchro.Synchronisation, null);
        // 0. État du serveur : liste complète de temps en temps, sinon seulement les changements (1 lecture)
        IReadOnlyList<Entete>? changes = null;
        if (!_toutRelire && _base.Curseur is { } cur && DateTime.UtcNow - _derniereLectureComplete < TimeSpan.FromMinutes(10))
            changes = await _serveur.ChangementsDepuisAsync(cur.AddSeconds(-2), ct);
        if (changes is null)
        {
            changes = await _serveur.ListerAsync(ct);
            _entetes.Clear();
            _derniereLectureComplete = DateTime.UtcNow;
            _toutRelire = false;
        }
        foreach (var h in changes.Where(h => Suivie(h.Id)))
        {
            _entetes[h.Id] = h;
            if (h.MiseAJour is { } t && (_base.Curseur is null || t > _base.Curseur)) _base.Curseur = t;
        }

        var local = Local();
        var vierge = _base.Parties.Count == 0 && Parties.Vierge(_hote.Exporter());

        // 1. Réception
        var recues = new Dictionary<string, string?>();
        var revRecues = new Dictionary<string, (long Rev, string Hash)>();
        foreach (var h in _entetes.Values)
        {
            _base.Parties.TryGetValue(h.Id, out var b);
            if (b is not null && b.Rev == h.Rev) continue;
            var hashLocal = Empreinte(local, h.Id);
            var hashServeur = h.Supprimee ? Parties.Supprimee : h.Hash;
            if (hashLocal == hashServeur) { _base.Parties[h.Id] = new EntreeBase { Rev = h.Rev, Hash = hashServeur }; _conflits.Remove(h.Id); continue; }
            var modifieIci = b is not null ? hashLocal != b.Reference : local.ContainsKey(h.Id) && !vierge;
            if (modifieIci) { _conflits[h.Id] = new Conflit(h.Id, Parties.Libelle(h.Id), h); continue; }
            if (h.Supprimee) { recues[h.Id] = null; revRecues[h.Id] = (h.Rev, Parties.Supprimee); continue; }
            var json = await _serveur.LireAsync(h, ct);
            if (json is null) continue;
            recues[h.Id] = json;
            revRecues[h.Id] = (h.Rev, h.Hash);
            _conflits.Remove(h.Id);
        }
        if (recues.Count > 0)
        {
            local = Appliquer(recues);
            foreach (var (id, (rev, hash)) in revRecues)
                _base.Parties[id] = new EntreeBase { Rev = rev, Hash = hash, Local = Empreinte(local, id) };
        }
        _hote.EnregistrerBase(_base);

        // 2. Envoi
        var ids = local.Keys.Concat(_base.Parties.Where(kv => kv.Value.Hash != Parties.Supprimee && Suivie(kv.Key)).Select(kv => kv.Key)).Distinct().ToList();
        foreach (var id in ids)
        {
            if (_conflits.ContainsKey(id)) continue;
            local.TryGetValue(id, out var json);
            var hash = json is null ? Parties.Supprimee : Parties.Empreinte(json);
            _base.Parties.TryGetValue(id, out var b);
            if (b is not null && b.Reference == hash) continue;
            if (b is null && json is null) continue;
            var r = await _serveur.EcrireAsync(id, b?.Rev ?? 0, json, hash, _appareil, ct);
            if (r.Ok)
            {
                _base.Parties[id] = new EntreeBase { Rev = r.Rev, Hash = hash, Local = hash };
                _entetes[id] = new Entete(id, r.Rev, hash, 0, json is null, _appareil, null);
            }
            else
            {
                if (r.Actuel is { } a) _entetes[id] = a; else _entetes.Remove(id);
                if (r.Actuel is { } x && x.Hash == hash) _base.Parties[id] = new EntreeBase { Rev = x.Rev, Hash = hash };
                else if (b is not null && r.Actuel is null) _base.Parties.Remove(id);
                else _conflits[id] = new Conflit(id, Parties.Libelle(id), r.Actuel);
            }
            _hote.EnregistrerBase(_base);
        }
        Publier(_conflits.Count > 0 ? PhaseSynchro.Conflit : PhaseSynchro.AJour, null, DateTime.Now, recues.Keys.Select(Parties.Libelle).ToList());
    }

    public int EnAttente()
    {
        var n = 0;
        foreach (var (id, json) in Local())
            if (!_base.Parties.TryGetValue(id, out var b) || b.Reference != Parties.Empreinte(json)) n++;
        return n;
    }

    /// <summary>État hors ligne (sans contacter le serveur), pour l'affichage.</summary>
    public void SignalerHorsLigne() => Publier(PhaseSynchro.HorsLigne, null);

    private void Publier(PhaseSynchro phase, string? erreur, DateTime? derniere = null, IReadOnlyList<string>? recues = null)
    {
        int attente;
        try { attente = EnAttente(); } catch { attente = Etat.EnAttente; }
        Etat = new EtatSynchro(phase, attente, _conflits.Values.ToList(), derniere ?? Etat.Derniere, erreur, recues ?? []);
        EtatChange?.Invoke(Etat);
    }

    public static string SerialiserBase(BaseSynchro b) => JsonSerializer.Serialize(b);
    public static BaseSynchro? LireBase(string json)
    {
        try { return string.IsNullOrWhiteSpace(json) ? null : JsonSerializer.Deserialize<BaseSynchro>(json); }
        catch (JsonException) { return null; }
    }
}

/// <summary>Erreur du service en ligne, avec un message compréhensible.</summary>
public sealed class ErreurEnLigne(string message, bool horsLigne = false) : Exception(message)
{
    public bool HorsLigne { get; } = horsLigne;
}
