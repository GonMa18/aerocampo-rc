$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$vbs = Join-Path $root 'launcher\Aerocampo RC.vbs'
$ico = Join-Path $root 'launcher\logo.ico'
$programs = [Environment]::GetFolderPath('Programs')
$lnk = Join-Path $programs 'Aerocampo RC.lnk'

if (-not (Test-Path -LiteralPath $vbs)) {
    throw "No se encontro el iniciador en $vbs"
}
if (-not (Test-Path -LiteralPath $ico)) {
    throw "No se encontro el logo en $ico"
}

$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($lnk)
$sc.TargetPath = Join-Path $env:SystemRoot 'System32\wscript.exe'
$sc.Arguments = '"' + $vbs + '"'
$sc.WorkingDirectory = $root
$sc.IconLocation = "$ico,0"
$sc.Description = 'Aerocampo RC - Simulador de vuelo RC'
$sc.Save()

Write-Host "Acceso directo creado en el menu Inicio: $lnk"
