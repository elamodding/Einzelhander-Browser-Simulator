@echo off
rem Installiert Einzelhandel-Live auf dem eigenen Windows-Rechner, ohne Administratorrechte.
rem Noch einmal gestartet, holt es die neueste Version. Spielstaende bleiben.
chcp 65001 >nul
title Einzelhandel-Live installieren
set "EH_DATEI=%~f0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$t = [IO.File]::ReadAllText($env:EH_DATEI, [Text.Encoding]::UTF8); Invoke-Expression $t.Substring($t.LastIndexOf('#PS#') + 4)"
if errorlevel 1 (
  if not defined EH_NICHT_STARTEN pause
  exit /b 1
)
exit /b 0
#PS#
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  [Console]::OutputEncoding = [Text.Encoding]::UTF8
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Das Spiel braucht ein 64-Bit-Windows ab Version 10.' }
  $url = if ($env:EH_UPDATE_URL) { $env:EH_UPDATE_URL } else { 'https://github.com/elamodding/Einzelhander-Browser-Simulator/releases' }
  $root = if ($env:EH_ORDNER) { $env:EH_ORDNER } else { Join-Path $env:LOCALAPPDATA 'Einzelhandel-Live' }
  $app = Join-Path $root 'app'
  New-Item -ItemType Directory -Force $app | Out-Null
  $work = Join-Path $app '.laden-installer'
  if (Test-Path $work) { Remove-Item -Recurse -Force $work }
  New-Item -ItemType Directory $work | Out-Null
  $info = Join-Path $work 'version.txt'
  Invoke-WebRequest -UseBasicParsing "$url/latest/download/einzelhandel-live-version.txt" -OutFile $info
  $version = (Get-Content -Raw $info).Trim()
  if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unerwartete Antwort von GitHub.' }
  $target = Join-Path $app $version
  if (-not (Test-Path $target)) {
    $name = "einzelhandel-live-lokal-$version-win-x64.zip"
    $zip = Join-Path $work $name
    Write-Host "Version $version wird geladen (etwa 40 MB) ..."
    Invoke-WebRequest -UseBasicParsing "$url/download/v$version/$name" -OutFile $zip
    Invoke-WebRequest -UseBasicParsing "$url/download/v$version/$name.sha256" -OutFile "$zip.sha256"
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($zip)
    $sum = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLower()
    $stream.Close()
    if ($sum -ne (Get-Content -Raw "$zip.sha256").Substring(0, 64)) { throw 'Der Download ist beschädigt. Versuche es noch einmal.' }
    Write-Host 'Wird entpackt ...'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $work)
    for ($i = 0; ; $i++) { try { Move-Item (Join-Path $work 'einzelhandel-live') $target; break } catch { if ($i -gt 20) { throw }; Start-Sleep -Milliseconds 500 } }
  }
  Remove-Item -Recurse -Force $work
  [IO.File]::WriteAllText((Join-Path $root 'aktuell.txt'), "$version`r`n")
  & (Join-Path $target 'bin\node.exe') (Join-Path $target 'lokal\start.mjs') einrichten
  if ($LASTEXITCODE) { throw 'Die Verknüpfungen ließen sich nicht anlegen.' }
  Write-Host 'Fertig. Du findest Einzelhandel-Live auf dem Desktop und im Startmenü.'
  if (-not $env:EH_NICHT_STARTEN) { Start-Process -WindowStyle Minimized (Join-Path $root 'Einzelhandel-Live.cmd') }
} catch {
  Write-Host "FEHLER: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
