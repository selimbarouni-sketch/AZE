using System.Security.Cryptography;
using System.Text;
using ExamenVH.Core.EnLigne;

namespace ExamenVH.App.Services;

/// <summary>Chiffrement du jeton de connexion pour l'utilisateur Windows courant (DPAPI).</summary>
public sealed class ProtecteurWindows : IProtecteur
{
    private static readonly byte[] Entropie = Encoding.UTF8.GetBytes("EXAMENVH.synchro-en-ligne");

    public string Proteger(string texte) =>
        Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(texte), Entropie, DataProtectionScope.CurrentUser));

    public string Deproteger(string texte) =>
        Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(texte), Entropie, DataProtectionScope.CurrentUser));
}
