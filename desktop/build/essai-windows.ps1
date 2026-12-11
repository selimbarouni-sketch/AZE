# Essai réel sur Windows : installe EXAMENVH, vérifie les raccourcis, parcourt les écrans
# (captures d'écran), modifie l'établissement, sauvegarde, puis ferme et contrôle les fichiers.
param(
    [Parameter(Mandatory)] [string] $Installeur,
    [Parameter(Mandatory)] [string] $Sortie
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Sortie | Out-Null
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
$noms = @('1-accueil','2-etablissement','3-sauvegardes','4-versions','5-journal','6-mises-a-jour')
for ($i = 0; $i -lt $items.Count; $i++) {
    $items[$i].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Capture $fenetre $noms[$i]
}
Ok "$($items.Count) écrans ouverts et capturés"

# 4. Établissement : modification enregistrée et journalisée
$items[1].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
Saisir $fenetre "Nom du chef d'établissement" 'Essai Automatique'
Cliquer $fenetre 'Enregistrer'
Start-Sleep 1
Capture $fenetre '7-etablissement-enregistre'
$items[4].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
Start-Sleep 1
Capture $fenetre '8-journal-apres-modification'

# 5. Sauvegarde manuelle et version
$items[2].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
Cliquer $fenetre 'Sauvegarder maintenant'
Start-Sleep 1
Capture $fenetre '9-sauvegardes-apres-clic'
if (Get-ChildItem "$racineExamen\Sauvegardes" -Filter '*Sauvegarde manuelle.db') { Ok "Sauvegarde manuelle créée" } else { Ko "Sauvegarde manuelle absente" }
$items[3].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
Saisir $fenetre 'Nom de la nouvelle version' 'Avant publication (essai)'
Cliquer $fenetre 'Créer une version'
Start-Sleep 1
Capture $fenetre '10-versions-apres-creation'

# 6. Modification non sauvegardée puis fermeture : sauvegarde « Fermeture »
$items[1].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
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
Capture $fenetre '11-reouverture-accueil'
try { Trouver $fenetre 'Le Proviseur : M. Essai Automatique' 10 | Out-Null; Ok "Données retrouvées après réouverture" } catch { Ko "Données non retrouvées après réouverture" }
$fenetre.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
Start-Sleep 2

Get-ChildItem "$racineExamen\Sauvegardes" | Select-Object Name, Length | Format-Table -AutoSize | Out-String | Add-Content (Join-Path $Sortie 'sauvegardes.txt')
$rapport | Set-Content (Join-Path $Sortie 'rapport.txt') -Encoding utf8
if ($echecs -gt 0) { Write-Host "$echecs échec(s)"; exit 1 }
Write-Host "Essai réel réussi."
