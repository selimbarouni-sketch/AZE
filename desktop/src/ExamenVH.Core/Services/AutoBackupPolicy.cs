namespace ExamenVH.Core.Services;

/// <summary>
/// Décide quand faire une sauvegarde automatique : quand des modifications attendent
/// depuis <see cref="Delai"/> sans nouvelle modification, ou au plus tard après <see cref="DelaiMax"/>.
/// </summary>
public sealed class AutoBackupPolicy
{
    public TimeSpan Delai { get; init; } = TimeSpan.FromMinutes(2);
    public TimeSpan DelaiMax { get; init; } = TimeSpan.FromMinutes(15);

    private DateTime? _premiere;
    private DateTime? _derniere;

    public bool ModificationsEnAttente => _premiere is not null;

    public void Modification(DateTime now)
    {
        _premiere ??= now;
        _derniere = now;
    }

    /// <summary>Vrai s'il faut sauvegarder maintenant.</summary>
    public bool Doit(DateTime now) =>
        _premiere is { } p && _derniere is { } d && (now - d >= Delai || now - p >= DelaiMax);

    public void Sauvegarde() { _premiere = null; _derniere = null; }
}
