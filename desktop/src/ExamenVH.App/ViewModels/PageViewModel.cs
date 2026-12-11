using CommunityToolkit.Mvvm.ComponentModel;

namespace ExamenVH.App.ViewModels;

public abstract partial class PageViewModel : ObservableObject
{
    public abstract string Titre { get; }
    /// <summary>Glyphe de la police Segoe Fluent Icons / Segoe MDL2 Assets.</summary>
    public abstract string Icone { get; }

    [ObservableProperty] private string _message = "";
    [ObservableProperty] private bool _messageErreur;

    /// <summary>Recharge les données affichées (appelé à chaque ouverture de l'écran).</summary>
    public virtual void Refresh() { }

    protected void Info(string texte) { MessageErreur = false; Message = texte; }
    protected void Erreur(string texte) { MessageErreur = true; Message = texte; }
}
