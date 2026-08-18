param(
    [Parameter(Mandatory = $true)]
    [string]$ScriptDir
)

$desktop = [Environment]::GetFolderPath("Desktop")
$lnkPath = Join-Path $desktop "Pressing.lnk"

if (-not (Test-Path $lnkPath)) {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($lnkPath)
    $shortcut.TargetPath = Join-Path $ScriptDir "Lancer-Pressing.bat"
    $shortcut.WorkingDirectory = $ScriptDir.TrimEnd("\")
    $shortcut.IconLocation = Join-Path $ScriptDir "Pressing.ico"
    $shortcut.WindowStyle = 7
    $shortcut.Save()
    Write-Host "Raccourci Pressing cree sur le Bureau."
}
