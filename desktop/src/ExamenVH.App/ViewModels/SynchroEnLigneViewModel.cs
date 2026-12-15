using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using ExamenVH.Core.EnLigne;

namespace ExamenVH.App.ViewModels;

/// <summary>Conflit affiché : modifié sur ce poste et sur un autre appareil.</summary>
public sealed record ConflitAffiche(string Id, string Libelle, string Detail);

/// <summary>
/// Synchronisation en ligne : mêmes données sur l'application Windows, le site et le téléphone.
/// Configuration du projet Firebase (valeurs publiques), connexion au compte, état et conflits.
/// </summary>
public partial class SynchroEnLigneViewModel : PageViewModel
{
    public override string Titre => "Synchronisation en ligne";
    public override string Icone => "";

    [ObservableProperty] private string _configTexte = "";
    [ObservableProperty] private string _projet = "";
    [ObservableProperty] private bool _configuree;
    [ObservableProperty] private bool _connecte;
    [ObservableProperty] private string _email = "";
    [ObservableProperty] private string _etat = "";
    [ObservableProperty] private string _derniere = "";
    [ObservableProperty] private int _enAttente;
    [ObservableProperty] private string _recues = "";
    [ObservableProperty] private bool _occupe;

    public ObservableCollection<ConflitAffiche> Conflits { get; } = [];

    public SynchroEnLigneViewModel()
    {
        AppServices.EnLigne.EtatChange += e => System.Windows.Application.Current?.Dispatcher.BeginInvoke(() => Afficher(e));
    }

    public static string Libelle(EtatSynchro? e) => e?.Phase switch
    {
        null or PhaseSynchro.Inactive => "Non connecté",
        PhaseSynchro.AJour => e.EnAttente > 0 ? "En ligne" : "Synchronisé",
        PhaseSynchro.Synchronisation => "Synchronisation…",
        PhaseSynchro.HorsLigne => e.EnAttente > 0 ? $"Hors ligne · {e.EnAttente} modification(s) en attente" : "Hors ligne",
        PhaseSynchro.Conflit => $"{e.Conflits.Count} conflit(s) à régler",
        PhaseSynchro.EnPause => "En attente : enregistrez l'écran en cours",
        PhaseSynchro.Erreur => "Erreur de synchronisation",
        _ => "",
    };

    public override void Refresh()
    {
        var s = AppServices.EnLigne;
        Projet = s.Config?.ProjectId ?? "";
        Configuree = s.Config is not null;
        Connecte = s.Connecte;
        Email = s.Email ?? Email;
        Afficher(s.Etat);
    }

    private void Afficher(EtatSynchro? e)
    {
        Connecte = AppServices.EnLigne.Connecte;
        Etat = Libelle(e) + (e?.Erreur is { } err ? " : " + err : "");
        Derniere = e?.Derniere?.ToString("dd/MM/yyyy HH:mm") ?? "—";
        EnAttente = e?.EnAttente ?? 0;
        if (e?.Recues is { Count: > 0 } r) Recues = $"Dernières données reçues : {string.Join(", ", r)}.";
        Conflits.Clear();
        foreach (var c in e?.Conflits ?? [])
            Conflits.Add(new ConflitAffiche(c.Id, c.Libelle, c.Serveur is { } h
                ? $"Version du serveur {(h.Supprimee ? "supprimée" : "modifiée")}{(h.Appareil is { } a ? $" depuis « {a} »" : "")}{(h.MiseAJour is { } t ? $", le {t.ToLocalTime():dd/MM/yyyy à HH:mm}" : "")}."
                : "Version du serveur absente."));
    }

    [RelayCommand]
    private void EnregistrerConfig()
    {
        try
        {
            var c = AppServices.EnLigne.EnregistrerConfig(ConfigTexte);
            ConfigTexte = "";
            Refresh();
            Info($"Projet en ligne « {c.ProjectId} » enregistré. Connectez-vous avec votre compte.");
        }
        catch (ErreurEnLigne ex) { Erreur(ex.Message); }
    }

    [RelayCommand]
    private async Task SeConnecter(System.Windows.Controls.PasswordBox? mdp)
    {
        if (mdp is null || string.IsNullOrWhiteSpace(Email) || mdp.Password.Length == 0) { Erreur("Indiquez l'adresse e-mail et le mot de passe du compte en ligne."); return; }
        Occupe = true;
        try
        {
            await AppServices.EnLigne.SeConnecterAsync(Email, mdp.Password);
            mdp.Clear();
            Info("Connecté. Première synchronisation en cours…");
            var e = await AppServices.EnLigne.SynchroniserAsync(complet: true);
            Info(e.Phase switch
            {
                PhaseSynchro.AJour => "Connecté : les données de ce poste sont synchronisées.",
                PhaseSynchro.Conflit => "Connecté. Certaines données diffèrent entre ce poste et le serveur : choisissez ci-dessous la version à garder.",
                _ => "Connecté. " + Libelle(e) + (e.Erreur is { } x ? " : " + x : ""),
            });
        }
        catch (ErreurEnLigne ex) { Erreur(ex.Message); }
        finally { Occupe = false; Refresh(); }
    }

    [RelayCommand]
    private void SeDeconnecter()
    {
        if (!Dialogues.Confirmer("Se déconnecter du compte en ligne ? Les données restent sur ce poste ; elles ne seront plus synchronisées.")) return;
        AppServices.EnLigne.Deconnecter();
        Refresh();
        Info("Déconnecté. Les données restent sur ce poste.");
    }

    [RelayCommand]
    private async Task SynchroniserMaintenant()
    {
        Occupe = true;
        try { Afficher(await AppServices.EnLigne.SynchroniserAsync(complet: true)); }
        finally { Occupe = false; }
    }

    [RelayCommand]
    private async Task GarderLocale(ConflitAffiche? c)
    {
        if (c is null || AppServices.EnLigne.Moteur is not { } m) return;
        if (!Dialogues.Confirmer($"« {c.Libelle} » : garder la version de ce poste ? Elle remplacera celle du serveur (et donc celle du site et du téléphone).")) return;
        Occupe = true;
        try { await m.GarderLocaleAsync(c.Id); Info($"« {c.Libelle} » : version de ce poste gardée."); }
        finally { Occupe = false; Refresh(); }
    }

    [RelayCommand]
    private async Task PrendreServeur(ConflitAffiche? c)
    {
        if (c is null || AppServices.EnLigne.Moteur is not { } m) return;
        if (!Dialogues.Confirmer($"« {c.Libelle} » : prendre la version du serveur ? Les modifications faites sur ce poste pour cette partie seront remplacées (une sauvegarde est faite avant).")) return;
        Occupe = true;
        try
        {
            AppServices.Sauvegarder("Avant conflit de synchronisation");
            await m.PrendreServeurAsync(c.Id);
            Info($"« {c.Libelle} » : version du serveur reprise.");
        }
        finally { Occupe = false; Refresh(); }
    }
}
