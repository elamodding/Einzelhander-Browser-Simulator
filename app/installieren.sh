#!/usr/bin/env bash
# Installiert die App Einzelhandel-Live auf dem eigenen Rechner (macOS oder Linux), ohne root.
# Noch einmal gestartet, holt es die neueste Version. Mit dem Wort entfernen dahinter verschwindet die App, der Spielstand bleibt.
set -euo pipefail
URL=${EH_UPDATE_URL:-https://github.com/elamodding/Einzelhander-Browser-Simulator/releases}
die() { echo "FEHLER: $*" >&2; exit 1; }
main() {
  local system arch root list version work name file sum game='' shell='' parts=() program
  [[ $EUID != 0 || -n ${EH_ORDNER:-} ]] || die "Starte das bitte ohne sudo, als normaler Benutzer."
  case $(uname -s) in
    Darwin) system=macos root="$HOME/Library/Application Support/Einzelhandel-Live" ;;
    Linux) system=linux root="$HOME/.local/share/einzelhandel-live" ;;
    *) die "Hier läuft nur macOS oder Linux. Für Windows gibt es Einzelhandel-Live-Setup.exe." ;;
  esac
  root=${EH_ORDNER:-$root}
  case $(uname -m) in x86_64) arch=x64 ;; arm64 | aarch64) arch=arm64 ;; *) die "Diesen Prozessor kenne ich nicht: $(uname -m)" ;; esac
  # Der Name des Programms steht im Pfad der laufenden App.
  # Gerade geschlossen braucht sie noch ein paar Sekunden.
  for _ in {1..10}; do pgrep -f "$root/teile/huelle-" > /dev/null || break; sleep 1; done
  if pgrep -f "$root/teile/huelle-" > /dev/null; then die "Einzelhandel-Live läuft noch. Schließe das Spiel zuerst."; fi
  if [[ ${1:-} == entfernen ]]; then
    rm -rf "${root:?}/teile" "${root:?}/vor-dem-update" "${root:?}"/{aktuell,vorher,eingerichtet}.txt "$HOME/Applications/Einzelhandel-Live.app" "$HOME/.local/bin/einzelhandel-live" "$HOME/.local/share/applications/einzelhandel-live.desktop"
    echo "Einzelhandel-Live ist entfernt. Dein Spielstand liegt noch hier: $root/daten"
    return
  fi
  list=$(curl -fsSL "$URL/latest/download/einzelhandel-live-app-$system-$arch.txt") || die "GitHub ist nicht erreichbar."
  version=$(head -n 1 <<< "$list")
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Unerwartete Antwort von GitHub."
  mkdir -p "$root/teile"
  work=$(mktemp -d "$root/teile/.laden.XXXXXX")
  echo "Einzelhandel-Live $version wird geladen …"
  while read -r name file sum _; do
    [[ $name =~ ^(huelle|karte|spiel)-[A-Za-z0-9_.-]+$ && $file =~ ^[A-Za-z0-9_.-]+$ ]] || die "Unerwartete Antwort von GitHub."
    parts+=("$name")
    case $name in huelle-*) shell=$name ;; spiel-*) game=$name ;; esac
    [[ ! -d $root/teile/$name ]] || continue
    curl -fL --progress-bar -o "$work/$file" "$URL/download/v$version/$file" < /dev/null
    [[ $(if command -v sha256sum > /dev/null; then sha256sum "$work/$file"; else shasum -a 256 "$work/$file"; fi | cut -d' ' -f1) == "$sum" ]] || die "Der Download ist beschädigt. Versuche es noch einmal."
    tar -xzf "$work/$file" -C "$work"
    # Ohne gültige Signatur startet ein Mac mit Apple-Chip kein Programm. Diese hier gilt nur auf diesem Rechner.
    if [[ $system == macos && $name == huelle-* ]]; then codesign --force --deep --sign - "$work/$name/Einzelhandel-Live.app" 2> /dev/null; fi
    mv "$work/$name" "$root/teile/$name"
  done < <(tail -n +2 <<< "$list")
  rm -rf "${work:?}"
  [[ -n $shell && -n $game ]] || die "Unerwartete Antwort von GitHub."
  printf '%s\n' "${parts[@]}" > "$root/aktuell.txt"
  rm -f "$root/vorher.txt"
  if [[ $system == macos ]]; then program=$root/teile/$shell/Einzelhandel-Live.app/Contents/MacOS/Einzelhandel-Live; else program=$root/teile/$shell/einzelhandel-live; fi
  ELECTRON_RUN_AS_NODE=1 "$program" "$root/teile/$game/app/einrichten.mjs" "$root" "$root/teile/$shell"
  if [[ $system == macos ]]; then echo "Fertig. Das Spiel liegt im Ordner Applications in deinem Benutzerordner."; else echo "Fertig. Du findest das Spiel im Startmenü."; fi
  if [[ -z ${EH_NICHT_STARTEN:-} ]]; then
    if [[ $system == macos ]]; then open "$root/teile/$shell/Einzelhandel-Live.app"; else (nohup "$program" --no-sandbox > /dev/null 2>&1 &); fi
  fi
}
main "$@"
