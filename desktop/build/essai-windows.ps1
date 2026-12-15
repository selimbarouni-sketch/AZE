# Essai réel sur Windows : installe EXAMENVH, vérifie les raccourcis, parcourt les écrans
# (captures d'écran), modifie l'établissement, sauvegarde, puis ferme et contrôle les fichiers.
param(
    [Parameter(Mandatory)] [string] $Installeur,
    [Parameter(Mandatory)] [string] $Sortie
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Sortie | Out-Null
# Chemin absolu : les boîtes de fichier ne connaissent pas le dossier courant du script
$Sortie = (Resolve-Path $Sortie).Path
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing, System.Windows.Forms
$rapport = New-Object System.Collections.Generic.List[string]
function Ok($m) { $rapport.Add("OK   $m"); Write-Host "OK   $m" }
function Ko($m) { $rapport.Add("ÉCHEC $m"); Write-Host "ÉCHEC $m"; $script:echecs++ }
$echecs = 0
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]

function Capture($fenetre, $nom) {
    Start-Sleep -Milliseconds 800
    $r = $fenetre.Current.BoundingRectangle
    $bmp = New-Object System.Drawing.Bitmap ([int]$r.Width), ([int]$r.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $bmp.Size)
    $bmp.Save((Join-Path $Sortie "$nom.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}
function Trouver($racine, $nom, $timeout = 20, $type = $null) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $nom)
    if ($type) {
        $c2 = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $type)
        $cond = New-Object System.Windows.Automation.AndCondition($cond, $c2)
    }
    for ($i = 0; $i -lt $timeout * 4; $i++) {
        $e = $racine.FindFirst($TS::Descendants, $cond)
        if ($e) { return $e }
        Start-Sleep -Milliseconds 250
    }
    throw "Élément introuvable : $nom"
}
function Cliquer($racine, $nom) {
    $b = Trouver $racine $nom 20 ([System.Windows.Automation.ControlType]::Button)
    $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}
function Contient($racine, $motif, $timeout = 20) {
    $c = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)
    for ($i = 0; $i -lt $timeout * 2; $i++) {
        foreach ($t in $racine.FindAll($TS::Descendants, $c)) { if ($t.Current.Name -like $motif) { return $t.Current.Name } }
        Start-Sleep -Milliseconds 500
    }
    $vus = @($racine.FindAll($TS::Descendants, $c) | ForEach-Object { $_.Current.Name } | Where-Object { $_ -match '\d' } | Select-Object -First 12) -join ' | '
    throw "Texte introuvable : $motif (textes vus : $vus)"
}
# Bouton d'une boîte de dialogue (OK, Valider…) dans n'importe quelle fenêtre ouverte
Add-Type @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Fenetres {
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    // Seules les boîtes d'EXAMENVH comptent (le poste peut avoir d'autres boîtes système ouvertes)
    static bool DeLApplication(IntPtr h) {
        uint pid; GetWindowThreadProcessId(h, out pid);
        try { return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName == "ExamenVH"; } catch { return false; }
    }
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    public static string Titre(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
    // WM_COMMAND avec l'identifiant du bouton : équivalent d'un clic, quelle que soit la langue de Windows
    public static void Commande(IntPtr h, int id) { PostMessage(h, 0x0111, (IntPtr)id, IntPtr.Zero); }
    public static List<IntPtr> Dialogues() {
        var l = new List<IntPtr>();
        EnumWindows((h, _) => { var sb = new StringBuilder(64); GetClassName(h, sb, 64); if (IsWindowVisible(h) && sb.ToString() == "#32770" && DeLApplication(h)) l.Add(h); return true; }, IntPtr.Zero);
        return l;
    }
}
"@
# Identifiants Win32 des boutons de MessageBox (IDOK, IDCANCEL, IDYES, IDNO)
$idsBoutons = @{ 'OK' = '1'; 'Annuler' = '2'; 'Oui' = '6'; 'Non' = '7' }
# Boîte « Ouvrir » / « Enregistrer sous » : reconnue à son champ de nom de fichier, quel que soit son titre
function EstBoiteFichier($h) {
    $d = $AE::FromHandle($h)
    foreach ($id in @('1148', '1001')) {
        if ($d.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, $id)))) { return $true }
    }
    return $false
}
function Repondre($nom) {
    $cb = New-Object System.Windows.Automation.AndCondition(
        (New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, $nom)),
        (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)))
    for ($i = 0; $i -lt 60; $i++) {
        # Boîtes de message Windows (#32770) de l'application (titre EXAMENVH ou titre de l'action)
        foreach ($h in [Fenetres]::Dialogues()) {
            $t = [Fenetres]::Titre($h)
            if ($idsBoutons.ContainsKey($nom) -and $t -notmatch '^(Ouvrir|Open|Enregistrer|Save)' -and -not (EstBoiteFichier $h)) {
                [Fenetres]::Commande($h, [int]$idsBoutons[$nom])
                Start-Sleep -Milliseconds 700
                return
            }
        }
        # Fenêtres WPF (saisie de confirmation…)
        foreach ($w in $AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
            $b = $w.FindFirst($TS::Descendants, $cb)
            if ($b) { $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); Start-Sleep -Milliseconds 500; return }
        }
        Start-Sleep -Milliseconds 250
    }
    $vues = ($AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { "« $($_.Current.Name) » ($($_.Current.ClassName))" }) -join ', '
    throw "Bouton de dialogue introuvable : $nom (fenêtres : $vues ; boîtes Windows : $(([Fenetres]::Dialogues() | ForEach-Object { [Fenetres]::Titre($_) }) -join ' | '))"
}
# Boîte « Ouvrir » / « Enregistrer sous » de Windows : nom de fichier (contrôle 1148 ou 1001) puis bouton 1,
# par identifiants (indépendant de la langue) ; à défaut, saisie au clavier
function DialogueFichier($chemin) {
    $chemin = [System.IO.Path]::GetFullPath($chemin)
    $h = $null
    for ($i = 0; $i -lt 40 -and -not $h; $i++) {
        $h = [Fenetres]::Dialogues() | Select-Object -First 1
        if (-not $h) { Start-Sleep -Milliseconds 250 }
    }
    if (-not $h) { throw "Boîte de fichier introuvable" }
    $d = $AE::FromHandle($h)
    $champ = $null
    foreach ($id in @('1148', '1001')) {
        $c = $d.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.AndCondition(
            (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, $id)),
            (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)))))
        if (-not $c) { $c = $d.FindFirst($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::AutomationIdProperty, $id))) }
        if ($c) { $champ = $c; break }
    }
    if ($champ) {
        $ok = $true
        try { $champ.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($chemin) } catch { $ok = $false }
        Start-Sleep -Milliseconds 400
        if ($ok) { [Fenetres]::Commande($h, 1) }
        else {
            [Fenetres]::SetForegroundWindow($h) | Out-Null
            Start-Sleep -Milliseconds 300
            [System.Windows.Forms.SendKeys]::SendWait('%n')
            [System.Windows.Forms.SendKeys]::SendWait($chemin)
            Start-Sleep -Milliseconds 400
            [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
        }
    } else {
        [Fenetres]::SetForegroundWindow($h) | Out-Null
        Start-Sleep -Milliseconds 300
        [System.Windows.Forms.SendKeys]::SendWait('%n')
        [System.Windows.Forms.SendKeys]::SendWait($chemin)
        Start-Sleep -Milliseconds 500
        [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    }
    for ($i = 0; $i -lt 20 -and ([Fenetres]::Dialogues() -contains $h); $i++) { Start-Sleep -Milliseconds 250 }
    if ([Fenetres]::Dialogues() -contains $h) {
        $t = [Fenetres]::Titre($h)
        # Message d'erreur éventuel ouvert par la boîte de fichier (fichier introuvable…) : on le ferme d'abord
        foreach ($m in @([Fenetres]::Dialogues() | Where-Object { $_ -ne $h })) { [Fenetres]::Commande($m, 1); [Fenetres]::Commande($m, 2) }
        Start-Sleep -Milliseconds 400
        [Fenetres]::Commande($h, 2)
        throw "La boîte « $t » ne s'est pas fermée (champ trouvé : $([bool]$champ))"
    }
    Start-Sleep 1
}
function Choisir($racine, $nomCombo, $element) {
    $cb = Trouver $racine $nomCombo 20 ([System.Windows.Automation.ControlType]::ComboBox)
    $cb.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    Start-Sleep -Milliseconds 500
    $it = Trouver $cb $element 10 ([System.Windows.Automation.ControlType]::ListItem)
    $it.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $cb.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse()
}
function ChoisirRang($racine, $nomCombo, $rang) {
    $cb = Trouver $racine $nomCombo 20 ([System.Windows.Automation.ControlType]::ComboBox)
    $cb.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    Start-Sleep -Milliseconds 500
    $items = $cb.FindAll($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem)))
    if ($items.Count -le $rang) { throw "Liste « $nomCombo » : $($items.Count) élément(s)" }
    $items[$rang].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $cb.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse()
    Start-Sleep 1
}
function Saisir($racine, $nom, $texte) {
    $t = Trouver $racine $nom 20 ([System.Windows.Automation.ControlType]::Edit)
    $t.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($texte)
}

# 1. Installation silencieuse
$racineExamen = 'C:\examen'
if (Test-Path $racineExamen) { Remove-Item -Recurse -Force $racineExamen }
$p = Start-Process -FilePath (Resolve-Path $Installeur) -ArgumentList '--silent' -PassThru -Wait
if ($p.ExitCode -eq 0) { Ok "Installation silencieuse" } else { Ko "Installation (code $($p.ExitCode))" }
$exe = Join-Path $env:LOCALAPPDATA 'ExamenVH\current\ExamenVH.exe'
if (Test-Path $exe) { Ok "Application installée dans $exe" } else { Ko "Exécutable absent : $exe" }

$bureau = [Environment]::GetFolderPath('Desktop')
$menu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
if (Get-ChildItem $bureau -Filter '*.lnk' | Where-Object Name -like '*EXAMENVH*') { Ok "Raccourci sur le Bureau" } else { Ko "Raccourci Bureau absent" }
if (Get-ChildItem $menu -Recurse -Filter '*.lnk' | Where-Object Name -like '*EXAMENVH*') { Ok "Raccourci dans le menu Démarrer" } else { Ko "Raccourci menu Démarrer absent" }

# 2. Lancement (l'installeur peut l'avoir déjà lancé)
Start-Sleep 3
if (-not (Get-Process ExamenVH -ErrorAction SilentlyContinue)) { Start-Process $exe | Out-Null }
$fenetre = $null
for ($i = 0; $i -lt 120 -and -not $fenetre; $i++) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'EXAMENVH')
    $fenetre = $AE::RootElement.FindFirst($TS::Children, $cond)
    if (-not $fenetre) { Start-Sleep -Milliseconds 500 }
}
if (-not $fenetre) { Ko "Fenêtre EXAMENVH introuvable"; $rapport | Set-Content (Join-Path $Sortie 'rapport.txt'); exit 1 }
Ok "Fenêtre principale ouverte"
try { $fenetre.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).SetWindowVisualState('Maximized') } catch {}

foreach ($s in 'ConvocationsProfs','ConvocationsEleves','Documents','Plannings','Resultats','Imports','Sauvegardes','Donnees') {
    if (Test-Path (Join-Path $racineExamen $s)) { Ok "Dossier C:\examen\$s" } else { Ko "Dossier C:\examen\$s absent" }
}
if (Test-Path "$racineExamen\Donnees\examenvh.db") { Ok "Base de données créée" } else { Ko "Base de données absente" }
if (Get-ChildItem "$racineExamen\Sauvegardes" -Filter '*Ouverture.db') { Ok "Sauvegarde à l'ouverture" } else { Ko "Pas de sauvegarde à l'ouverture" }

# 3. Parcours des écrans
$menuList = Trouver $fenetre 'Menu'
$items = $menuList.FindAll($TS::Children, [System.Windows.Automation.Condition]::TrueCondition)
$noms = @('accueil','tableau-de-bord','guide','etablissement','sessions','eleves','enseignants','salles','amenagements','specialites','epreuves','repartition','surveillances','grilles','profs','oraux','moteur-oraux','ancien-oraux','convocations-eleves','convocations-enseignants','secretariat','publication','incidents','resultats','apparence','import','reprise','sauvegardes','en-ligne','versions','journal','mises-a-jour')
function Ecran($nom) {
    $i = [array]::IndexOf($noms, $nom)
    $items[$i].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Start-Sleep -Milliseconds 700
}
for ($i = 0; $i -lt $items.Count; $i++) {
    $items[$i].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Capture $fenetre ("{0:00}-{1}" -f ($i + 1), $noms[$i])
}
if ($items.Count -eq $noms.Count) { Ok "$($items.Count) écrans ouverts et capturés" } else { Ko "$($items.Count) écrans au lieu de $($noms.Count)" }

# 4. Établissement : modification enregistrée et journalisée
Ecran 'etablissement'
Saisir $fenetre "Nom du chef d'établissement" 'Essai Automatique'
Cliquer $fenetre 'Enregistrer'
Start-Sleep 1
Capture $fenetre '20-etablissement-enregistre'
Ecran 'journal'
Start-Sleep 1
Capture $fenetre '21-journal-apres-modification'

# 5. Sauvegarde manuelle et version
Ecran 'sauvegardes'
Cliquer $fenetre 'Sauvegarder maintenant'
Start-Sleep 1
Capture $fenetre '22-sauvegardes-apres-clic'
if (Get-ChildItem "$racineExamen\Sauvegardes" -Filter '*Sauvegarde manuelle.db') { Ok "Sauvegarde manuelle créée" } else { Ko "Sauvegarde manuelle absente" }
Ecran 'versions'
Saisir $fenetre 'Nom de la nouvelle version' 'Avant publication (essai)'
Cliquer $fenetre 'Créer une version'
Start-Sleep 1
Capture $fenetre '23-versions-apres-creation'

# 5 bis. Lot 2 : reprise du fichier du site, sessions, élèves, salles, import, export
$fixture = (Resolve-Path (Join-Path $PSScriptRoot '..\tests\ExamenVH.Core.Tests\Donnees\projet-v5.json')).Path
try {
    Ecran 'reprise'
    Cliquer $fenetre 'Choisir le fichier .json…'
    DialogueFichier $fixture
    Contient $fenetre '*Contenu : 2 session(s), 3 élève(s)*' | Out-Null
    Capture $fenetre '24-reprise-apercu'
    Cliquer $fenetre 'Remplacer les données par ce fichier'
    Repondre 'OK'
    Contient $fenetre 'Reprise terminée*' | Out-Null
    Capture $fenetre '25-reprise-terminee'
    if (Get-ChildItem "$racineExamen\Sauvegardes" -Filter '*Avant reprise.db') { Ok "Reprise du fichier du site (sauvegarde « Avant reprise » faite)" } else { Ko "Sauvegarde « Avant reprise » absente" }
    Contient $fenetre '*Session : DNB blanc janvier*' 5 | Out-Null
    Ok "Session active du fichier reprise (en-tête)"
} catch { Ko "Reprise du site : $_" }

try {
    Ecran 'eleves'
    Contient $fenetre '2 élève(s) affiché(s) sur 2*' | Out-Null
    Capture $fenetre '26-eleves-apres-reprise'
    Ok "Élèves de la session repris"
    Cliquer $fenetre 'Ajouter un élève'
    Cliquer $fenetre 'Enregistrer'
    Contient $fenetre '3 élève(s) affiché(s) sur 3*' | Out-Null
    Ok "Élève ajouté et enregistré"
} catch { Ko "Élèves : $_" }

try {
    Ecran 'salles'
    Saisir $fenetre 'Nom de la salle' 'Salle'
    Saisir $fenetre 'Série de' '101'
    Saisir $fenetre 'Série à' '103'
    Cliquer $fenetre 'Créer la salle'
    Contient $fenetre '3 salle(s) créée(s)*' | Out-Null
    Capture $fenetre '27-salles-creees'
    Ok "Série de salles créée"
} catch { Ko "Salles : $_" }

try {
    $csv = Join-Path $Sortie 'professeurs.csv'
    "Civilité;Nom;Prénom;Discipline;Indisponibilités de surveillance`r`nMme;ESSAI;Claire;Lettres;lundi matin`r`nM.;MARTIN;Claire;Lettres;" | Set-Content $csv -Encoding utf8
    # La liste des enseignants est figée dans le fichier repris : on la rouvre à la modification
    Ecran 'enseignants'
    Cliquer $fenetre 'Verrou de la liste'
    Capture $fenetre '27b-enseignants'
    Ecran 'import'
    Choisir $fenetre "Type d'import" 'Professeurs'
    Cliquer $fenetre 'Choisir le fichier…'
    DialogueFichier $csv
    Contient $fenetre '1 nouveau(x)*1 mise(s) à jour*' | Out-Null
    Capture $fenetre '28-import-apercu'
    Cliquer $fenetre 'Importer'
    Repondre 'OK'
    Contient $fenetre 'Import terminé : 1 ajouté(s), 1 mis à jour*' | Out-Null
    Ok "Import des professeurs (aperçu, ajout, mise à jour)"
} catch { Ko "Import : $_" }

try {
    Ecran 'sessions'
    Saisir $fenetre 'Nom de la nouvelle session' 'Bac blanc essai'
    Cliquer $fenetre 'Créer la session'
    Contient $fenetre "Session « Bac blanc essai » créée*" | Out-Null
    Capture $fenetre '29-sessions'
    Ok "Session créée"
} catch { Ko "Sessions : $_" }

# 5 ter. Lot 3 : épreuves (examen blanc par classes) et répartition automatique
try {
    Ecran 'epreuves'
    Contient $fenetre '2 épreuve(s) dans la session*' | Out-Null
    $onglet = Trouver $fenetre 'Examens blancs' 20 ([System.Windows.Automation.ControlType]::ListItem)
    $onglet.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Cliquer $fenetre 'Ajouter une épreuve'
    Contient $fenetre '*aucune classe choisie, personne ne compose*' | Out-Null
    Capture $fenetre '28b-epreuves-blanc'
    Cliquer $fenetre 'Enregistrer'
    Contient $fenetre '3 épreuve(s) dans la session*' | Out-Null
    Ok "Épreuve d'examen blanc ajoutée (alerte « aucune classe » affichée)"
} catch { Ko "Épreuves : $_" }

try {
    Ecran 'repartition'
    Capture $fenetre '28c-repartition-avant'
    Cliquer $fenetre 'Répartition automatique'
    Repondre 'OK'
    Contient $fenetre 'Répartition appliquée : 3 candidat(s) placé(s)*' | Out-Null
    Contient $fenetre '3 élève(s) placé(s) sur 3*' | Out-Null
    Capture $fenetre '28d-repartition-apres'
    Ok "Répartition automatique (3 candidats placés)"
} catch { Ko "Répartition : $_" }

try {
    # Option « ne pas mélanger les classes » : cochée, répartition relancée, puis décochée
    $cbc = Trouver $fenetre 'Ne pas mélanger les classes' 20 ([System.Windows.Automation.ControlType]::CheckBox)
    $tgc = $cbc.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    $tgc.Toggle()
    Start-Sleep -Milliseconds 800
    $cbc = Trouver $fenetre 'Ne pas mélanger les classes' 20 ([System.Windows.Automation.ControlType]::CheckBox)
    $tgc = $cbc.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    if ($tgc.Current.ToggleState -ne 'On') { throw "option « classes séparées » non cochée" }
    Contient $fenetre '*Classes séparées : chaque salle ne reçoit qu''une classe*' | Out-Null
    Cliquer $fenetre 'Répartition automatique'
    Repondre 'OK'
    Contient $fenetre '3 élève(s) placé(s) sur 3*' | Out-Null
    Capture $fenetre '28d1-classes-separees'
    $tgc.Toggle()
    Start-Sleep -Milliseconds 800
    Ok "Option « Ne pas mélanger les classes » : cochée, répartition relancée, décochée"
} catch { Ko "Classes séparées : $_" }

try {
    # Salle propre à une épreuve : répartir la première épreuve à part, puis revenir à la salle habituelle
    ChoisirRang $fenetre 'Répartition de' 1
    Cliquer $fenetre 'Répartir cette épreuve'
    Repondre 'OK'
    Contient $fenetre '«*» répartie : * candidat(s) dans * salle(s)*' | Out-Null
    Capture $fenetre '28d2-repartition-epreuve'
    Ok "Répartition propre à une épreuve appliquée"
    Cliquer $fenetre 'Revenir à la salle habituelle'
    Repondre 'OK'
    Contient $fenetre '*suit de nouveau la salle habituelle*' | Out-Null
    Cliquer $fenetre 'Répartir cette épreuve'
    Repondre 'OK'
    Contient $fenetre '«*» répartie : *' | Out-Null
    Cliquer $fenetre 'Garder ces salles pour toute la session'
    Repondre 'OK'
    Contient $fenetre 'Salles de «*» gardées pour toute la session*' | Out-Null
    ChoisirRang $fenetre 'Répartition de' 0
    Contient $fenetre '3 élève(s) placé(s) sur 3*' | Out-Null
    Ok "Retour à la salle habituelle, puis salles de l'épreuve gardées pour toute la session"
} catch { Ko "Répartition par épreuve : $_" }

# 5 quater. Lot 4 : surveillances (moteur, grilles par salle, vue par enseignant, exports)
try {
    Ecran 'surveillances'
    Capture $fenetre '28e-surveillances'
    Cliquer $fenetre 'Générer les surveillances'
    Contient $fenetre 'Proposition : * modification(s)*' | Out-Null
    Capture $fenetre '28f-surveillances-proposition'
    Cliquer $fenetre 'Appliquer'
    Contient $fenetre 'Proposition appliquée : * modification(s)*' | Out-Null
    Ok "Moteur de surveillance : proposition générée puis appliquée"
} catch { Ko "Moteur de surveillance : $_" }

try {
    $cb = Trouver $fenetre "Équilibrer au prorata des heures d'enseignement" 20 ([System.Windows.Automation.ControlType]::CheckBox)
    $tgl = $cb.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    $tgl.Toggle()
    Start-Sleep -Milliseconds 800
    if ($tgl.Current.ToggleState -ne 'On') { throw "option « au prorata » non cochée" }
    Contient $fenetre 'Épreuves du *' | Out-Null
    Capture $fenetre '28f2-recap-heures'
    Ok "Récapitulatif des heures : équilibre en salle, période des épreuves, option au prorata"
} catch { Ko "Récapitulatif des heures : $_" }

try {
    $xl = Join-Path $Sortie 'surveillances-essai.xlsx'
    Cliquer $fenetre 'Excel'
    DialogueFichier $xl
    $pdf = Join-Path $Sortie 'tableau-service-essai.pdf'
    Cliquer $fenetre 'Tableau de service'
    DialogueFichier $pdf
    if ((Test-Path $xl) -and (Test-Path $pdf) -and ([System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($pdf), 0, 4)) -eq '%PDF') { Ok "Exports Excel et PDF des surveillances" }
    else { Ko "Exports des surveillances absents ou illisibles" }
} catch { Ko "Exports des surveillances : $_" }

try {
    Ecran 'grilles'
    Contient $fenetre '* épreuve(s) affichée(s).' | Out-Null
    Capture $fenetre '28g-grilles'
    Cliquer $fenetre 'Tout effacer'
    Repondre 'OK'
    Contient $fenetre 'Planning vidé*' | Out-Null
    Cliquer $fenetre 'Auto-Planning'
    Repondre 'OK'
    Contient $fenetre 'Surveillances générées : *' | Out-Null
    Capture $fenetre '28h-grilles-auto'
    $pdfj = Join-Path $Sortie 'planning-jour-essai.pdf'
    Cliquer $fenetre 'PDF jour visible (A4)'
    DialogueFichier $pdfj
    if (Test-Path $pdfj) { Ok "Planning des salles : effacer, auto-planning, PDF du jour" } else { Ko "PDF du planning du jour absent" }
} catch { Ko "Planning des salles : $_" }

try {
    Ecran 'profs'
    Trouver $fenetre 'Synthèse des charges' 20 | Out-Null
    Capture $fenetre '28i-vue-enseignant'
    Ok "Vue par enseignant ouverte (synthèse des charges)"
} catch { Ko "Vue par enseignant : $_" }

# 5 quinquies. Lot 5 : documents (convocations, PV, pochettes)
function EstPdf($f) { (Test-Path $f) -and ([System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($f), 0, 4)) -eq '%PDF' }
try {
    Ecran 'convocations-eleves'
    Trouver $fenetre 'Consignes et mentions légales' 20 | Out-Null
    Capture $fenetre '28j-convocations-eleves'
    $c1 = Join-Path $Sortie 'convocations-eleves-essai.pdf'
    Cliquer $fenetre 'Convocations (individuelles par élève)'
    DialogueFichier $c1
    Contient $fenetre 'Document enregistré*' | Out-Null
    $c2 = Join-Path $Sortie 'pv-a3-essai.pdf'
    Cliquer $fenetre 'PV salles (A3 recto-verso, consignes)'
    DialogueFichier $c2
    $c3 = Join-Path $Sortie 'pochettes-essai.pdf'
    Cliquer $fenetre 'Pochettes salles (A4 par salle)'
    DialogueFichier $c3
    Contient $fenetre 'Dernière génération le *' | Out-Null
    if ((EstPdf $c1) -and (EstPdf $c2) -and (EstPdf $c3)) { Ok "Convocations élèves, PV de salle A3 et pochettes produits" } else { Ko "Documents élèves absents ou illisibles" }
} catch { Ko "Convocations élèves : $_" }

try {
    Ecran 'convocations-enseignants'
    Trouver $fenetre 'Instructions spécifiques surveillants' 20 | Out-Null
    Capture $fenetre '28k-convocations-enseignants'
    $c4 = Join-Path $Sortie 'convocations-surveillants-essai.pdf'
    Cliquer $fenetre 'Convocations surveillance'
    DialogueFichier $c4
    if (EstPdf $c4) { Ok "Convocations des surveillants produites" } else { Ko "Convocations des surveillants absentes" }
} catch { Ko "Convocations enseignants : $_" }

try {
    Ecran 'secretariat'
    Trouver $fenetre 'Pochette orga' 20 | Out-Null
    Capture $fenetre '28l-secretariat'
    $s1 = Join-Path $Sortie 'synthese-salles-essai.pdf'
    Cliquer $fenetre 'Imprimer Synthèse'
    DialogueFichier $s1
    $s2 = Join-Path $Sortie 'etiquettes-essai.pdf'
    Cliquer $fenetre 'Étiquettes toutes'
    DialogueFichier $s2
    $s3 = Join-Path $Sortie 'pv-a3-couverture-essai.pdf'
    Cliquer $fenetre 'PV Salles A3'
    DialogueFichier $s3
    $s4 = Join-Path $Sortie 'recap-surveillants-essai.pdf'
    Cliquer $fenetre 'Récap Surveillants'
    DialogueFichier $s4
    if ((EstPdf $s1) -and (EstPdf $s2) -and (EstPdf $s3) -and (EstPdf $s4)) { Ok "Secrétariat : synthèse, étiquettes, PV A3 et récap surveillants produits" } else { Ko "Documents du secrétariat absents ou illisibles" }
} catch { Ko "Secrétariat : $_" }

try {
    $export = Join-Path $Sortie 'export-essai.json'
    Ecran 'reprise'
    Cliquer $fenetre 'Exporter le projet (.json)…'
    DialogueFichier $export
    Start-Sleep 1
    $j = Get-Content $export -Raw -Encoding utf8 | ConvertFrom-Json
    if ($j.config.schoolName -eq 'LFI Victor Hugo' -and $j.schemaVersion -eq 5 -and $j.teachers.Count -eq 2 -and $j.rooms.Count -eq 5 -and $j.exams.Count -eq 3 -and $j.distribution.B12.Count -eq 3) { Ok "Export au format du site relisible (épreuves et répartition comprises)" } else { Ko "Export incomplet" }
} catch { Ko "Export : $_" }

# 5 sexies. Lot 6 : oraux (DNB, stage, EAF), ancien module et planification automatique
function Onglet($racine, $nom) {
    $t = Trouver $racine $nom 20 ([System.Windows.Automation.ControlType]::TabItem)
    $t.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Start-Sleep -Milliseconds 700
}
function Cocher($racine, $nom) {
    $c = Trouver $racine $nom 20 ([System.Windows.Automation.ControlType]::CheckBox)
    $tg = $c.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    if ($tg.Current.ToggleState -ne 'On') { $tg.Toggle() }
    Start-Sleep -Milliseconds 500
}
# Date saisie dans un sélecteur de date : texte ISO puis Entrée (validation du sélecteur), puis bouton d'ajout
function SaisirDate($racine, $nomSelecteur, $iso, $bouton) {
    $dp = Trouver $racine $nomSelecteur 20
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
    $ed = $dp.FindFirst($TS::Descendants, $cond)
    if (-not $ed) { throw "Champ de saisie du sélecteur « $nomSelecteur » introuvable" }
    $ed.SetFocus()
    $ed.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($iso)
    Start-Sleep -Milliseconds 300
    [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
    Start-Sleep -Milliseconds 500
    Cliquer $racine $bouton
    Start-Sleep -Milliseconds 800
}
try {
    Ecran 'oraux'
    Onglet $fenetre 'Oral du DNB'
    Contient $fenetre '3 élève(s) de 3e, dont 0*' | Out-Null
    Capture $fenetre '28m-oraux-dnb'
    SaisirDate $fenetre 'Nouvelle date' '2027-06-15' 'Ajouter la date'
    Cocher $fenetre 'B12'
    Contient $fenetre 'Capacité : * groupe(s)*' | Out-Null
    Cliquer $fenetre 'Calculer le planning du DNB'
    Contient $fenetre 'Proposition : 3 passage(s)*' | Out-Null
    Capture $fenetre '28n-oraux-dnb-proposition'
    Cliquer $fenetre 'Appliquer le planning du DNB'
    Contient $fenetre "Planning de l'oral du DNB enregistré*" | Out-Null
    Ok "Oral du DNB : date, salle, planning calculé puis appliqué"
    $d1 = Join-Path $Sortie 'oral-dnb-essai.xlsx'
    Cliquer $fenetre "Excel de l'oral du DNB"
    DialogueFichier $d1
    $d2 = Join-Path $Sortie 'oral-dnb-essai.pdf'
    Cliquer $fenetre "Imprimer l'oral du DNB"
    DialogueFichier $d2
    if ((Test-Path $d1) -and (EstPdf $d2)) { Ok "Oral du DNB : exports Excel et PDF" } else { Ko "Exports de l'oral du DNB absents" }
} catch { Ko "Oral du DNB : $_" }

try {
    Onglet $fenetre 'Oral de stage'
    Cliquer $fenetre 'Reprendre les 3e de la session'
    Contient $fenetre "3 élève(s). L'oral de stage*" | Out-Null
    Contient $fenetre '2 intitulé(s) de stage à compléter.' | Out-Null
    Capture $fenetre '28o-oraux-stage'
    Ok "Oral de stage : élèves de 3e repris"
    Onglet $fenetre 'Oral de français (EAF)'
    Contient $fenetre 'Journée type d''un examinateur*' | Out-Null
    Capture $fenetre '28p-oraux-eaf'
    Ok "Oral de français : horaires et journée type affichés"
} catch { Ko "Oraux stage / EAF : $_" }

try {
    Ecran 'moteur-oraux'
    Contient $fenetre "Définissez d'abord*" | Out-Null
    Ecran 'ancien-oraux'
    SaisirDate $fenetre "Nouvelle date d'oral" '2027-06-16' "Ajouter la date d'oral"
    Onglet $fenetre 'Jurys'
    Cliquer $fenetre 'Ajouter un jury'
    Contient $fenetre '1 jury(s) configuré(s)' | Out-Null
    Capture $fenetre '28q-ancien-oraux-jurys'
    Ok "Ancien module d'oraux : date et jury ajoutés"
    Ecran 'moteur-oraux'
    Cliquer $fenetre 'Calculer le planning des oraux'
    Contient $fenetre 'Proposition : 3 candidat(s) placé(s)*' | Out-Null
    Cliquer $fenetre 'Appliquer le planning des oraux'
    Contient $fenetre 'Planning des oraux enregistré*' | Out-Null
    Capture $fenetre '28r-moteur-oraux'
    $l1 = Join-Path $Sortie 'listes-passage-essai.pdf'
    Cliquer $fenetre 'Listes de passage (PDF)'
    DialogueFichier $l1
    if (EstPdf $l1) { Ok "Planification automatique des oraux appliquée, listes de passage produites" } else { Ko "Listes de passage absentes" }
    Ecran 'ancien-oraux'
    Onglet $fenetre 'Planning'
    Contient $fenetre 'Planning de passage' | Out-Null
    Capture $fenetre '28s-ancien-oraux-planning'
    $l2 = Join-Path $Sortie 'convocations-oraux-essai.pdf'
    Cliquer $fenetre 'Convocations élèves'
    DialogueFichier $l2
    if (EstPdf $l2) { Ok "Ancien module : convocations des candidats produites" } else { Ko "Convocations de l'ancien module absentes" }
} catch { Ko "Ancien module / planification des oraux : $_" }

# 5 septies. Lot 7 : contrôle et publication, tableau de bord, incidents, comparaison de versions
try {
    Ecran 'convocations-eleves'
    Contient $fenetre 'Contrôle avant impression : *' | Out-Null
    Ecran 'publication'
    Contient $fenetre 'Publication bloquée : *' | Out-Null
    Capture $fenetre '29a-publication'
    $r = Join-Path $Sortie 'rapport-controle-essai.pdf'
    Cliquer $fenetre 'Rapport des conflits (PDF)'
    DialogueFichier $r
    if (EstPdf $r) { Ok "Contrôle avant publication : rapport des conflits produit" } else { Ko "Rapport des conflits absent" }
    # Premier groupe bloquant qui présente des problèmes (l'oral de stage en a : 3 élèves sans passage)
    $g = $null
    foreach ($l in @('Oral de stage : chaque élève a un passage et un jury de 2 enseignants', 'Les documents nécessaires ont été générés et sont à jour',
                     'Toutes les salles ont leurs surveillants', "Oral du DNB : élèves placés et jurys complets (2 enseignants)")) {
        try { $null = Trouver $fenetre $l 2 } catch { continue }
        Cliquer $fenetre $l
        Start-Sleep -Milliseconds 500
        try { $null = Trouver $fenetre "Justification : $l" 2 ([System.Windows.Automation.ControlType]::Edit); $g = $l; break } catch { Cliquer $fenetre $l }
    }
    if (-not $g) { throw "Aucun groupe bloquant à justifier trouvé" }
    Saisir $fenetre "Justification : $g" 'Essai automatique : dérogation motivée'
    Cliquer $fenetre "Accorder une dérogation : $g"
    Contient $fenetre "Dérogation accordée : $g" | Out-Null
    Contient $fenetre 'Dérogation accordée par *' | Out-Null
    Capture $fenetre '29b-publication-derogation'
    Cliquer $fenetre "Retirer la dérogation : $g"
    Contient $fenetre "Dérogation retirée : $g" | Out-Null
    Ok "Contrôle avant publication : dérogation accordée puis retirée"
} catch { Ko "Contrôle avant publication : $_" }

try {
    Ecran 'tableau-de-bord'
    Contient $fenetre 'Problèmes à résoudre' | Out-Null
    Contient $fenetre 'Calendrier des épreuves – toutes sessions' | Out-Null
    Capture $fenetre '29c-tableau-de-bord'
    $r = Join-Path $Sortie 'recapitulatif-essai.pdf'
    Cliquer $fenetre 'Récapitulatif PDF'
    DialogueFichier $r
    if (EstPdf $r) { Ok "Tableau de bord : indicateurs, calendrier et récapitulatif PDF" } else { Ko "Récapitulatif direction absent" }
} catch { Ko "Tableau de bord : $_" }

try {
    Ecran 'incidents'
    Cliquer $fenetre "Enregistrer l'événement"
    Contient $fenetre 'Choisissez un candidat ou un enseignant.' | Out-Null
    Choisir $fenetre 'Type' 'Retard'
    Choisir $fenetre 'Enseignant' 'ESSAI Claire'
    Saisir $fenetre 'Description' 'Arrivée à 8 h 40'
    Cliquer $fenetre "Enregistrer l'événement"
    Contient $fenetre 'Retard enregistré(e).' | Out-Null
    Contient $fenetre '* enregistrement(s)' | Out-Null
    Contient $fenetre 'Arrivée à 8 h 40' | Out-Null
    Capture $fenetre '29d-incidents'
    $x = Join-Path $Sortie 'incidents-essai.xlsx'
    Cliquer $fenetre 'Excel des incidents'
    DialogueFichier $x
    $r = Join-Path $Sortie 'incidents-essai.pdf'
    Cliquer $fenetre 'PDF des incidents'
    DialogueFichier $r
    if ((Test-Path $x) -and (EstPdf $r)) { Ok "Incidents : retard enregistré, exports Excel et PDF" } else { Ko "Exports des incidents absents" }
} catch { Ko "Incidents : $_" }

try {
    Ecran 'versions'
    Saisir $fenetre 'Nom de la nouvelle version' 'Essai comparaison'
    Cliquer $fenetre 'Créer une version'
    $cb = Trouver $fenetre 'Version de référence' 20 ([System.Windows.Automation.ControlType]::ComboBox)
    $cb.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
    Start-Sleep -Milliseconds 500
    $it = $cb.FindAll($TS::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::ListItem))) |
        Where-Object { $_.Current.Name -like '* – Essai comparaison' } | Select-Object -First 1
    if (-not $it) { throw "Version « Essai comparaison » absente de la liste" }
    $it.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $cb.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Collapse()
    Contient $fenetre 'Aucune différence.' | Out-Null
    Ok "Versions : comparaison avec l'état actuel"
} catch { Ko "Versions (comparaison) : $_" }

# 5 octies. Résultats : import des notes, analyse, graphiques, relevés, simulation
try {
    Ecran 'resultats'
    Onglet $fenetre 'Import des notes'
    Contient $fenetre 'Aperçu de la base (3 élèves)' | Out-Null
    $csv = Join-Path $Sortie 'notes-essai.csv'
    "Nom;Prénom;Français;Maths;HG;SVT`r`nDUPONT;Marie;14;16;12;15" | Set-Content $csv -Encoding utf8
    Cliquer $fenetre 'Sélectionner le classeur'
    DialogueFichier $csv
    Contient $fenetre "1 notes d'élèves mises à jour." | Out-Null
    $b = Join-Path $Sortie 'bordereau-essai.xlsx'
    Cliquer $fenetre 'Bordereaux vides'
    DialogueFichier $b
    Capture $fenetre '29e-resultats-import'
    if (Test-Path $b) { Ok "Résultats : import des notes et bordereau vierge" } else { Ko "Bordereau vierge absent" }

    Onglet $fenetre 'Analyse statistique'
    Contient $fenetre 'Français : moyenne 14.00/20*' | Out-Null
    $r = Join-Path $Sortie 'analyse-essai.pdf'
    Cliquer $fenetre 'Exporter rapport'
    DialogueFichier $r
    Capture $fenetre '29f-resultats-analyse'
    if (EstPdf $r) { Ok "Résultats : analyse statistique et rapport PDF" } else { Ko "Rapport d'analyse absent" }

    Onglet $fenetre 'Graphiques'
    Contient $fenetre 'Moyenne par classe' | Out-Null
    Capture $fenetre '29g-resultats-graphiques'

    Onglet $fenetre 'Relevés de notes'
    $r1 = Join-Path $Sortie 'releves-essai.pdf'
    Cliquer $fenetre 'Édition batch PDF'
    DialogueFichier $r1
    $r2 = Join-Path $Sortie 'pochettes-resultats-essai.pdf'
    Cliquer $fenetre 'Générer pochettes'
    DialogueFichier $r2
    if ((EstPdf $r1) -and (EstPdf $r2)) { Ok "Résultats : relevés de notes et pochettes divisionnelles" } else { Ko "Relevés ou pochettes absents" }

    Onglet $fenetre 'Simulation'
    Saisir $fenetre 'Rechercher un élève (simulation)' 'dupont'
    Contient $fenetre '1 candidat(s)' | Out-Null
    $x = Join-Path $Sortie 'simulation-essai.xlsx'
    Cliquer $fenetre 'Exporter XLS'
    DialogueFichier $x
    $f = Join-Path $Sortie 'fiches-simulation-essai.pdf'
    Cliquer $fenetre 'Fiches PDF'
    DialogueFichier $f
    Cliquer $fenetre 'Verrou de la simulation'
    Contient $fenetre 'Simulation verrouillée.' | Out-Null
    Cliquer $fenetre 'Verrou de la simulation'
    Capture $fenetre '29h-resultats-simulation'
    if ((Test-Path $x) -and (EstPdf $f)) { Ok "Résultats : simulation, export Excel, fiches PDF et verrou" } else { Ko "Exports de la simulation absents" }
} catch { Ko "Résultats : $_" }

try {
    Ecran 'etablissement'
    Cliquer $fenetre 'Dessiner'
    $d = $null
    for ($i = 0; $i -lt 40 -and -not $d; $i++) {
        $cond = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'Dessiner la signature')
        $d = $AE::RootElement.FindFirst($TS::Children, $cond)
        if (-not $d) { $d = $fenetre.FindFirst($TS::Descendants, $cond) }
        if (-not $d) { Start-Sleep -Milliseconds 250 }
    }
    if (-not $d) { throw "Fenêtre de dessin absente" }
    Trouver $d 'Zone de signature' 10 | Out-Null
    Capture $d '29i-signature-dessin'
    Cliquer $d 'Annuler'
    Ok "Établissement : signature dessinée (cadre de dessin)"
} catch { Ko "Signature dessinée : $_" }

# 5 quinquies. Secondes et autres classes : import, onglet « Autres classes », répartition
try {
    $csv2 = Join-Path $Sortie 'secondes.csv'
    "Nom;Prénom;Classe`r`nSECONDE;Un;2A`r`nSECONDE;Deux;2A" | Set-Content $csv2 -Encoding utf8
    Ecran 'import'
    Choisir $fenetre "Type d'import" 'Autres classes (examens blancs)'
    Cliquer $fenetre 'Choisir le fichier…'
    DialogueFichier $csv2
    Contient $fenetre '2 nouveau(x)*' | Out-Null
    Cliquer $fenetre 'Importer'
    Repondre 'OK'
    Contient $fenetre 'Import terminé : 2 ajouté(s)*' | Out-Null
    Ecran 'repartition'
    $ong = Trouver $fenetre 'Autres classes (2)' 20 ([System.Windows.Automation.ControlType]::ListItem)
    $ong.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Start-Sleep -Milliseconds 800
    Capture $fenetre '29j-autres-classes'
    # Aucune épreuve de la session ne comprend la classe 2A : l'écran l'explique au lieu de les ignorer
    Contient $fenetre '*2 élève(s) ne passent aucune épreuve de la session (classes 2A)*' | Out-Null
    Ok "Secondes (autres classes) : import, onglet « Autres classes » et explication affichée"
} catch { Ko "Autres classes : $_" }

# 5 sexies. Thèmes : chaque thème appliqué (clic réel), écrans capturés, retour au thème par défaut
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class Souris {
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
    public static void Clic(int x, int y) { SetCursorPos(x, y); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
"@
try {
    $themes = @('Classique', 'Tricolore', 'Djerba', 'Émeraude', 'Sable', 'Nuit', 'Contraste', 'EXAMENVH (par défaut)')
    $k = 0
    foreach ($t in $themes) {
        $k++
        Ecran 'apparence'
        $rb = Trouver $fenetre $t 20 ([System.Windows.Automation.ControlType]::RadioButton)
        $rb.SetFocus()
        $r = $rb.Current.BoundingRectangle
        [Souris]::Clic([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
        Start-Sleep -Milliseconds 900
        $rb = Trouver $fenetre $t 20 ([System.Windows.Automation.ControlType]::RadioButton)
        if (-not $rb.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { throw "thème « $t » non appliqué" }
        Capture $fenetre ("40-theme-{0}-apparence" -f $k)
        Ecran 'repartition'
        Capture $fenetre ("40-theme-{0}-repartition" -f $k)
        Ecran 'surveillances'
        Capture $fenetre ("40-theme-{0}-surveillances" -f $k)
    }
    Ok "Thèmes : $($themes.Count) thèmes appliqués et capturés, retour au thème par défaut"
} catch { Ko "Thèmes : $_" }

# Boîte restée ouverte après un échec : on la ferme pour poursuivre l'essai
foreach ($h in [Fenetres]::Dialogues()) { Ko "Boîte restée ouverte : $([Fenetres]::Titre($h))"; [Fenetres]::Commande($h, 2) }
Start-Sleep 1

# 5 octies. Synchronisation en ligne : configuration enregistrée, connexion refusée avec une clé d'essai
try {
    Ecran 'en-ligne'
    Contient $fenetre '*Enregistrez d''abord la configuration*' 10 | Out-Null
    Saisir $fenetre 'Configuration Firebase' "const firebaseConfig = { apiKey: 'AIzaSyEssai-essai-essai-essai-0000', projectId: 'examenvh-essai' };"
    Cliquer $fenetre 'Enregistrer la configuration'
    Contient $fenetre '*Projet en ligne « examenvh-essai » enregistré*' 10 | Out-Null
    Ok "En ligne : configuration du projet enregistrée"
    Saisir $fenetre 'Adresse e-mail du compte en ligne' 'essai@essai.test'
    $mdp = Trouver $fenetre 'Mot de passe du compte en ligne' 10
    $mdp.SetFocus(); [System.Windows.Forms.SendKeys]::SendWait('Essai12345678')
    Cliquer $fenetre 'Se connecter et synchroniser'
    try { Contient $fenetre '*Configuration du projet en ligne invalide*' 30 | Out-Null; Ok "En ligne : clé d'essai refusée par Firebase, message clair, rien d'enregistré" }
    catch { try { Contient $fenetre '*Pas de connexion au service en ligne*' 5 | Out-Null; Ok "En ligne : pas d'Internet sur le poste d'essai, message clair" } catch { Ko "En ligne : message de connexion attendu absent" } }
    Capture $fenetre '29j-en-ligne'
    if (-not (Get-ChildItem "$racineExamen\Donnees" -File | Select-String -Pattern 'Essai12345678' -SimpleMatch -Quiet)) { Ok "En ligne : mot de passe jamais enregistré" } else { Ko "En ligne : mot de passe retrouvé dans la base" }
} catch { Ko "Synchronisation en ligne : $_" }

# 6. Modification non sauvegardée puis fermeture : sauvegarde « Fermeture »
Ecran 'etablissement'
Saisir $fenetre 'Ville' 'Houmt Souk'
Cliquer $fenetre 'Enregistrer'
Start-Sleep 1
$fenetre.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
for ($i = 0; $i -lt 40 -and (Get-Process ExamenVH -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
if (Get-Process ExamenVH -ErrorAction SilentlyContinue) { Ko "L'application ne s'est pas fermée" } else { Ok "Fermeture propre" }
if (Get-ChildItem "$racineExamen\Sauvegardes" -Filter '*Fermeture.db') { Ok "Sauvegarde à la fermeture" } else { Ko "Pas de sauvegarde à la fermeture" }

# 7. Réouverture : les données sont conservées
Start-Process $exe | Out-Null
$fenetre = $null
for ($i = 0; $i -lt 120 -and -not $fenetre; $i++) {
    $cond = New-Object System.Windows.Automation.PropertyCondition($AE::NameProperty, 'EXAMENVH')
    $fenetre = $AE::RootElement.FindFirst($TS::Children, $cond)
    if (-not $fenetre) { Start-Sleep -Milliseconds 500 }
}
try { $fenetre.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).SetWindowVisualState('Maximized') } catch {}
Capture $fenetre '30-reouverture-accueil'
try { Trouver $fenetre 'Le Proviseur : M. TEST' 10 | Out-Null; Ok "Données retrouvées après réouverture" } catch { Ko "Données non retrouvées après réouverture" }
$fenetre.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
Start-Sleep 2

Get-ChildItem "$racineExamen\Sauvegardes" | Select-Object Name, Length | Format-Table -AutoSize | Out-String | Add-Content (Join-Path $Sortie 'sauvegardes.txt')
$rapport | Set-Content (Join-Path $Sortie 'rapport.txt') -Encoding utf8
if ($echecs -gt 0) { Write-Host "$echecs échec(s)"; exit 1 }
Write-Host "Essai réel réussi."
