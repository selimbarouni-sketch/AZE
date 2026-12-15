using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ExamenVH.Core.EnLigne;

/// <summary>
/// Configuration publique du projet Firebase (identifiants « web », publics par nature : la sécurité
/// repose sur le compte et les règles Firestore). Aucun identifiant privilégié n'est embarqué.
/// </summary>
public sealed record ConfigEnLigne(string ApiKey, string ProjectId, string? AuthDomain = null, string? Emulateur = null)
{
    /// <summary>À remplir à la mise en service avec la configuration web du projet de l'établissement.</summary>
    public static readonly ConfigEnLigne? ProjetEnLigne = null;

    /// <summary>Lit le bloc « firebaseConfig » tel que la console Firebase l'affiche, ou du JSON.</summary>
    public static ConfigEnLigne Lire(string texte)
    {
        string? Champ(string nom)
        {
            var m = Regex.Match(texte ?? "", "[\"']?" + nom + "[\"']?\\s*:\\s*[\"']([^\"']+)[\"']");
            return m.Success ? m.Groups[1].Value.Trim() : null;
        }
        var key = Champ("apiKey");
        var pid = Champ("projectId");
        if (key is null || pid is null)
            throw new ErreurEnLigne("Configuration incomplète : apiKey et projectId sont indispensables (copiez le bloc « firebaseConfig » de la console Firebase).");
        if (!Regex.IsMatch(key, "^[A-Za-z0-9_-]{20,}$")) throw new ErreurEnLigne("apiKey invalide.");
        if (!Regex.IsMatch(pid, "^[a-z0-9-]{4,40}$")) throw new ErreurEnLigne("projectId invalide.");
        return new ConfigEnLigne(key, pid, Champ("authDomain") ?? $"{pid}.firebaseapp.com");
    }

    public string Serialiser() => JsonSerializer.Serialize(new { apiKey = ApiKey, projectId = ProjectId, authDomain = AuthDomain });

    public static ConfigEnLigne? Depuis(string json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return Lire(json); } catch (ErreurEnLigne) { return null; }
    }

    internal string Auth => Emulateur is null ? "https://identitytoolkit.googleapis.com" : $"http://{Emulateur}:9099/identitytoolkit.googleapis.com";
    internal string Jetons => Emulateur is null ? "https://securetoken.googleapis.com" : $"http://{Emulateur}:9099/securetoken.googleapis.com";
    internal string Firestore => Emulateur is null ? "https://firestore.googleapis.com" : $"http://{Emulateur}:8080";
}

/// <summary>Compte en ligne (Firebase Authentication, e-mail et mot de passe) par l'API REST.</summary>
public sealed class CompteEnLigne(ConfigEnLigne config, HttpClient http)
{
    private string? _jeton;
    private DateTime _expire;

    public string? Uid { get; private set; }
    public string? Email { get; private set; }
    /// <summary>Jeton de renouvellement (à conserver chiffré sur le poste ; jamais le mot de passe).</summary>
    public string? JetonRenouvellement { get; private set; }
    public bool Connecte => JetonRenouvellement is not null;

    public async Task SeConnecterAsync(string email, string motDePasse, CancellationToken ct = default)
    {
        var r = await Envoyer(() => http.PostAsJsonAsync($"{config.Auth}/v1/accounts:signInWithPassword?key={config.ApiKey}",
            new { email = email.Trim(), password = motDePasse, returnSecureToken = true }, ct), ct);
        Prendre(r["idToken"], r["refreshToken"], r["localId"], r["expiresIn"]);
        Email = r["email"]?.GetValue<string>() ?? email.Trim();
    }

    /// <summary>Reprend une connexion enregistrée sur le poste.</summary>
    public void Reprendre(string uid, string email, string jetonRenouvellement)
    {
        Uid = uid; Email = email; JetonRenouvellement = jetonRenouvellement; _jeton = null;
    }

    public void Deconnecter() { Uid = Email = JetonRenouvellement = _jeton = null; }

    public async Task<string> JetonAsync(CancellationToken ct = default)
    {
        if (_jeton is not null && DateTime.UtcNow < _expire) return _jeton;
        if (JetonRenouvellement is null) throw new ErreurEnLigne("Non connecté au compte en ligne.");
        var r = await Envoyer(() => http.PostAsync($"{config.Jetons}/v1/token?key={config.ApiKey}",
            new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "refresh_token", ["refresh_token"] = JetonRenouvellement }), ct), ct);
        Prendre(r["id_token"], r["refresh_token"], r["user_id"], r["expires_in"]);
        return _jeton!;
    }

    private void Prendre(JsonNode? jeton, JsonNode? renouv, JsonNode? uid, JsonNode? expire)
    {
        _jeton = jeton?.GetValue<string>() ?? throw new ErreurEnLigne("Réponse de connexion incomplète.");
        JetonRenouvellement = renouv?.GetValue<string>() ?? JetonRenouvellement;
        Uid = uid?.GetValue<string>() ?? Uid;
        var s = int.TryParse(expire?.GetValue<string>(), out var v) ? v : 3600;
        _expire = DateTime.UtcNow.AddSeconds(Math.Max(60, s - 120));
    }

    private static async Task<JsonObject> Envoyer(Func<Task<HttpResponseMessage>> f, CancellationToken ct)
    {
        HttpResponseMessage rep;
        try { rep = await f(); }
        catch (HttpRequestException) { throw new ErreurEnLigne("Pas de connexion au service en ligne (Internet ?).", horsLigne: true); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new ErreurEnLigne("Le service en ligne ne répond pas.", horsLigne: true); }
        var corps = await rep.Content.ReadAsStringAsync(ct);
        var o = (JsonNode.Parse(corps.Length > 0 ? corps : "{}") as JsonObject) ?? [];
        if (rep.IsSuccessStatusCode) return o;
        var code = o["error"]?["message"]?.GetValue<string>() ?? rep.StatusCode.ToString();
        throw new ErreurEnLigne(code switch
        {
            _ when code.StartsWith("INVALID_LOGIN_CREDENTIALS") || code.StartsWith("EMAIL_NOT_FOUND") || code.StartsWith("INVALID_PASSWORD") || code.StartsWith("INVALID_EMAIL")
                => "Adresse e-mail ou mot de passe incorrect.",
            _ when code.StartsWith("USER_DISABLED") => "Ce compte est désactivé.",
            _ when code.StartsWith("TOO_MANY_ATTEMPTS") => "Trop d'essais : réessayez dans quelques minutes.",
            _ when code.StartsWith("TOKEN_EXPIRED") || code.StartsWith("INVALID_REFRESH_TOKEN") || code.StartsWith("USER_NOT_FOUND")
                => "La connexion en ligne a expiré : reconnectez-vous (Synchronisation en ligne).",
            _ when code.StartsWith("API_KEY") || code.Contains("API key") => "Configuration du projet en ligne invalide (apiKey).",
            _ => $"Connexion refusée par le service en ligne ({code}).",
        });
    }
}

/// <summary>
/// Stockage des parties dans Firestore (API REST), même organisation que le site
/// (src/cloud/firestoreBackend.ts) : etablissements/{uid}/parties/{partie} et ses morceaux {rev}_{i}.
/// Écriture atomique (commit) avec condition sur la version lue : jamais d'écrasement à l'aveugle.
/// </summary>
public sealed class FirestoreRest(ConfigEnLigne config, CompteEnLigne compte, HttpClient http) : IServeurSynchro
{
    private string Racine => $"projects/{config.ProjectId}/databases/(default)/documents";
    private string Url(string chemin) => $"{config.Firestore}/v1/{Racine}/{chemin}";
    private string Parties => $"etablissements/{compte.Uid}/parties";
    private static string Seg(string s) => Uri.EscapeDataString(s);
    private string NomEntete(string id) => $"{Racine}/{Parties}/{id}";
    private string NomMorceau(string id, long rev, int i) => $"{Racine}/{Parties}/{id}/morceaux/{rev}_{i}";

    private async Task<HttpResponseMessage> Requete(HttpMethod m, string url, JsonNode? corps, CancellationToken ct)
    {
        var req = new HttpRequestMessage(m, url);
        req.Headers.Authorization = new("Bearer", await compte.JetonAsync(ct));
        if (corps is not null) req.Content = new StringContent(corps.ToJsonString(), System.Text.Encoding.UTF8, "application/json");
        try { return await http.SendAsync(req, ct); }
        catch (HttpRequestException) { throw new ErreurEnLigne("Pas de connexion au service en ligne (Internet ?).", horsLigne: true); }
        catch (TaskCanceledException) when (!ct.IsCancellationRequested) { throw new ErreurEnLigne("Le service en ligne ne répond pas.", horsLigne: true); }
    }

    private static async Task<JsonNode?> Lire(HttpResponseMessage r, CancellationToken ct)
    {
        var s = await r.Content.ReadAsStringAsync(ct);
        if (r.IsSuccessStatusCode) return JsonNode.Parse(s.Length > 0 ? s : "{}");
        var msg = (JsonNode.Parse(s.Length > 0 ? s : "{}") as JsonObject)?["error"]?["status"]?.GetValue<string>() ?? r.StatusCode.ToString();
        throw new ErreurEnLigne(r.StatusCode switch
        {
            HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized => "Accès refusé par le serveur (règles Firestore ou compte).",
            HttpStatusCode.NotFound => "Base Firestore introuvable : vérifiez qu'elle est créée dans la console Firebase.",
            HttpStatusCode.TooManyRequests => "Quota du service en ligne atteint pour aujourd'hui : la synchronisation reprendra plus tard.",
            _ => $"Erreur du service en ligne ({msg}).",
        }, horsLigne: r.StatusCode is HttpStatusCode.ServiceUnavailable or HttpStatusCode.GatewayTimeout);
    }

    private static Entete? VersEntete(JsonNode? doc)
    {
        if (doc?["name"]?.GetValue<string>() is not { } nom || doc["fields"] is not JsonObject f) return null;
        static string? S(JsonNode? v) => v?["stringValue"]?.GetValue<string>();
        static long L(JsonNode? v) => long.TryParse(v?["integerValue"]?.GetValue<string>(), out var x) ? x : 0;
        DateTimeOffset? t = DateTimeOffset.TryParse(f["updatedAt"]?["timestampValue"]?.GetValue<string>(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d) ? d : null;
        return new Entete(nom[(nom.LastIndexOf('/') + 1)..], L(f["rev"]), S(f["hash"]) ?? "", (int)L(f["n"]),
            f["deleted"]?["booleanValue"]?.GetValue<bool>() ?? false, S(f["device"]), t);
    }

    public async Task<IReadOnlyList<Entete>> ListerAsync(CancellationToken ct = default)
    {
        var r = new List<Entete>();
        string? page = null;
        do
        {
            var url = Url(Parties) + "?pageSize=300" + (page is null ? "" : "&pageToken=" + Seg(page));
            var o = await Lire(await Requete(HttpMethod.Get, url, null, ct), ct);
            foreach (var d in o?["documents"] as JsonArray ?? []) if (VersEntete(d) is { } e) r.Add(e);
            page = o?["nextPageToken"]?.GetValue<string>();
        } while (page is not null);
        return r;
    }

    public async Task<IReadOnlyList<Entete>?> ChangementsDepuisAsync(DateTimeOffset depuis, CancellationToken ct = default)
    {
        var q = new JsonObject
        {
            ["structuredQuery"] = new JsonObject
            {
                ["from"] = new JsonArray(new JsonObject { ["collectionId"] = "parties" }),
                ["where"] = new JsonObject
                {
                    ["fieldFilter"] = new JsonObject
                    {
                        ["field"] = new JsonObject { ["fieldPath"] = "updatedAt" },
                        ["op"] = "GREATER_THAN_OR_EQUAL",
                        ["value"] = new JsonObject { ["timestampValue"] = depuis.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.ffffffZ", CultureInfo.InvariantCulture) },
                    },
                },
            },
        };
        var o = await Lire(await Requete(HttpMethod.Post, $"{config.Firestore}/v1/{Racine}/etablissements/{compte.Uid}:runQuery", q, ct), ct);
        return (o as JsonArray ?? []).Select(x => VersEntete(x?["document"])).OfType<Entete>().ToList();
    }

    private async Task<Entete?> EnteteAsync(string id, CancellationToken ct)
    {
        var r = await Requete(HttpMethod.Get, Url($"{Parties}/{Seg(id)}"), null, ct);
        if (r.StatusCode == HttpStatusCode.NotFound) return null;
        return VersEntete(await Lire(r, ct));
    }

    public async Task<string?> LireAsync(Entete e, CancellationToken ct = default)
    {
        if (e.Supprimee) return null;
        var sb = new System.Text.StringBuilder();
        for (var i = 0; i < e.N; i++)
        {
            var r = await Requete(HttpMethod.Get, Url($"{Parties}/{Seg(e.Id)}/morceaux/{e.Rev}_{i}"), null, ct);
            if (r.StatusCode == HttpStatusCode.NotFound) return null; // remplacé entre-temps
            sb.Append((await Lire(r, ct))?["fields"]?["d"]?["stringValue"]?.GetValue<string>());
        }
        return sb.ToString();
    }

    public async Task<ResultatEcriture> EcrireAsync(string id, long baseRev, string? json, string hash, string appareil, CancellationToken ct = default)
    {
        // Lecture de l'en-tête et de son horodatage exact : condition de l'écriture atomique
        var r0 = await Requete(HttpMethod.Get, Url($"{Parties}/{Seg(id)}"), null, ct);
        JsonNode? doc = r0.StatusCode == HttpStatusCode.NotFound ? null : await Lire(r0, ct);
        var actuel = VersEntete(doc);
        if ((actuel?.Rev ?? 0) != baseRev) return new ResultatEcriture(false, 0, actuel);
        var rev = baseRev + 1;
        var morceaux = json is null ? [] : EnLigne.Parties.Morceaux(json);
        var ecritures = new JsonArray();
        for (var i = 0; i < morceaux.Count; i++)
            ecritures.Add(new JsonObject { ["update"] = new JsonObject { ["name"] = NomMorceau(id, rev, i), ["fields"] = new JsonObject { ["d"] = new JsonObject { ["stringValue"] = morceaux[i] } } } });
        for (var i = 0; i < (actuel?.N ?? 0); i++)
            ecritures.Add(new JsonObject { ["delete"] = NomMorceau(id, actuel!.Rev, i) });
        var condition = doc?["updateTime"]?.GetValue<string>() is { } ut ? new JsonObject { ["updateTime"] = ut } : new JsonObject { ["exists"] = false };
        ecritures.Add(new JsonObject
        {
            ["update"] = new JsonObject
            {
                ["name"] = NomEntete(id),
                ["fields"] = new JsonObject
                {
                    ["rev"] = new JsonObject { ["integerValue"] = rev.ToString(CultureInfo.InvariantCulture) },
                    ["hash"] = new JsonObject { ["stringValue"] = hash },
                    ["n"] = new JsonObject { ["integerValue"] = morceaux.Count.ToString(CultureInfo.InvariantCulture) },
                    ["deleted"] = new JsonObject { ["booleanValue"] = json is null },
                    ["device"] = new JsonObject { ["stringValue"] = appareil },
                },
            },
            ["currentDocument"] = condition,
            ["updateTransforms"] = new JsonArray(new JsonObject { ["fieldPath"] = "updatedAt", ["setToServerValue"] = "REQUEST_TIME" }),
        });
        var rc = await Requete(HttpMethod.Post, $"{config.Firestore}/v1/{Racine}:commit", new JsonObject { ["writes"] = ecritures }, ct);
        if (rc.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Conflict or HttpStatusCode.PreconditionFailed)
        {
            var apres = await EnteteAsync(id, ct);
            if ((apres?.Rev ?? 0) != baseRev) return new ResultatEcriture(false, 0, apres);
        }
        await Lire(rc, ct);
        return new ResultatEcriture(true, rev, null);
    }
}
