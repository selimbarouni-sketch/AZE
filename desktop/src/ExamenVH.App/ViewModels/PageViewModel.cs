using CommunityToolkit.Mvvm.ComponentModel;

namespace ExamenVH.App.ViewModels;

public abstract partial class PageViewModel : ObservableObject
{
    public abstract string Titre { get; }
    /// <summary>Glyphe de la police Segoe Fluent Icons / Segoe MDL2 Assets.</summary>
    public abstract string Icone { get; }

    /// <summary>L'écran gère lui-même son défilement (grandes listes) : pas de barre de défilement générale.</summary>
    public virtual bool DefileSeul => false;

    [ObservableProperty] private string _message = "";
    [ObservableProperty] private bool _messageErreur;

    /// <summary>Recharge les données affichées (appelé à chaque ouverture de l'écran).</summary>
    public virtual void Refresh() { }

    protected void Info(string texte) { MessageErreur = false; Message = texte; }
    protected void Erreur(string texte) { MessageErreur = true; Message = texte; }
}
