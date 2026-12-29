#!/usr/bin/env bash
# Installiert die App Einzelhandel-Live auf dem eigenen Rechner (macOS oder Linux), ohne root.
# Fragt nach dem Ordner, dorthin kommt alles. Noch einmal gestartet, holt es die neueste Version oder zieht mit dem Spielstand um.
#   --ordner PFAD   Ordner ohne Nachfrage festlegen
#   entfernen       App entfernen, der Spielstand bleibt
set -euo pipefail
URL=${EH_UPDATE_URL:-https://github.com/elamodding/Einzelhander-Browser-Simulator/releases}
die() { echo "FEHLER: $*" >&2; exit 1; }
own() { [[ -f $1/aktuell.txt || -f $1/daten/einzelhandel.db ]]; }
foreign() { ! own "$1" && [[ -d $1 && -n $(ls -A "$1") ]]; }
closed() {
  # Gerade geschlossen braucht das Spiel noch ein paar Sekunden. Der Ordner steht im Pfad der laufenden App.
  for _ in {1..10}; do pgrep -f -- "$1/teile/huelle-|$1/app/0.2.0/bin/" > /dev/null || return 0; sleep 1; done
  die "Einzelhandel-Live läuft noch. Schließe das Spiel zuerst."
}
remove_game() { # ohne Spielstand, und nur was sicher vom Spiel ist
  rm -rf "${1:?}"/teile/{huelle,karte,spiel}-* "${1:?}"/teile/.laden* "${1:?}/vor-dem-update" "${1:?}"/{aktuell,vorher,eingerichtet}.txt
  if [[ -f $1/app/0.2.0/lokal/start.mjs ]]; then rm -rf "${1:?}/app" "${1:?}"/einzelhandel-live.sh "${1:?}"/Einzelhandel-Live.command "${1:?}"/symbol.*; fi
  rmdir "$1/teile" 2> /dev/null || true
}
main() {
  local system arch root old='' wish=${EH_ORDNER:-} delete=false list version work name file sum game='' shell='' parts=() program moved=false
  while (($#)); do
    case $1 in
      --ordner) wish=${2:-}; [[ -n $wish ]] || die "Nach --ordner fehlt der Pfad."; shift ;;
      entfernen) delete=true ;;
      *) die "Unbekannte Angabe: $1" ;;
    esac
    shift
  done
  [[ $EUID != 0 || -n $wish ]] || $delete || die "Starte das bitte ohne sudo, als normaler Benutzer."
  # Das Startsymbol verrät, wo das Spiel bisher liegt.
  case $(uname -s) in
    Darwin) system=macos root="$HOME/Library/Application Support/Einzelhandel-Live"; old=$(readlink "$HOME/Applications/Einzelhandel-Live.app" 2> /dev/null | sed 's|/teile/huelle-.*||') || true ;;
    Linux) system=linux root="$HOME/.local/share/einzelhandel-live"; old=$(sed -n -e 's|/teile/spiel-[^/]*/app/symbol.png$||' -e 's|^Icon=||p' "$HOME/.local/share/applications/einzelhandel-live.desktop" 2> /dev/null) || true; old=${old%/symbol.png} ;;
    *) die "Hier läuft nur macOS oder Linux. Für Windows gibt es Einzelhandel-Live-Setup.exe." ;;
  esac
  case $(uname -m) in x86_64) arch=x64 ;; arm64 | aarch64) arch=arm64 ;; *) die "Diesen Prozessor kenne ich nicht: $(uname -m)" ;; esac
  if [[ -z $old ]] || ! own "$old"; then old=''; if own "$root"; then old=$root; fi; fi
  root=${old:-$root}
  if $delete; then
    root=${wish:-$root}
    own "$root" || die "Ich finde Einzelhandel-Live hier nicht: $root"
    closed "$root"
    remove_game "$root"
    rm -rf "$HOME/Applications/Einzelhandel-Live.app" "$HOME/.local/bin/einzelhandel-live" "$HOME/.local/share/applications/einzelhandel-live.desktop"
    echo "Einzelhandel-Live ist entfernt. Dein Spielstand liegt noch hier: $root/daten"
    return
  fi

  if [[ -z $wish && -z ${EH_NICHT_STARTEN:-} ]] && { exec 3<> /dev/tty; } 2> /dev/null; then
    printf 'In welchen Ordner soll das Spiel? Dorthin kommt alles, auch Spielstand und Updates.\nMit Enter nimmst du: %s\nOrdner: ' "$root" >&3
    # Ohne -r, denn ein ins Terminal gezogener Ordner kommt mit Backslash vor Leerzeichen an.
    # shellcheck disable=SC2162
    read wish <&3 || true
    exec 3>&-
  fi
  root=${wish:-$root}
  # shellcheck disable=SC2088
  case $root in '~' | '~/'*) root=$HOME${root:1} ;; esac
  [[ $root == /* ]] || root=$PWD/$root
  while [[ $root == */ && $root != / ]]; do root=${root%/}; done
  if foreign "$root"; then root=${root%/}/Einzelhandel-Live; echo "In dem Ordner liegen schon andere Dateien, das Spiel bekommt darin einen eigenen."; fi
  if foreign "$root"; then die "Auch in $root liegen schon andere Dateien. Wähle einen leeren Ordner."; fi
  mkdir -p "$root/teile" 2> /dev/null || true
  [[ -w $root/teile ]] || die "In $root darfst du nicht schreiben. Wähle einen anderen Ordner."
  # Links auflösen, damit derselbe Ordner nicht als Umzug gilt.
  root=$(cd "$root" && pwd -P)
  if [[ -n $old && $(cd "$old" && pwd -P) == "$root" ]]; then old=''; fi
  closed "$root"
  if [[ -n $old ]]; then closed "$old"; fi

  list=$(curl -fsSL "$URL/latest/download/einzelhandel-live-app-$system-$arch.txt") || die "GitHub ist nicht erreichbar."
  version=$(head -n 1 <<< "$list")
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Unerwartete Antwort von GitHub."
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

  if [[ -n $old && -f $old/daten/einzelhandel.db ]]; then
    if [[ -e $root/daten ]]; then echo "Im neuen Ordner liegt schon ein Spielstand, damit geht es weiter. Der bisherige bleibt hier: $old/daten"
    else
      rm -rf "${root:?}/daten-umzug"
      cp -R "$old/daten" "$root/daten-umzug" || { rm -rf "${root:?}/daten-umzug"; die "Der Spielstand ließ sich nicht kopieren. Das Spiel bleibt, wo es war: $old"; }
      mv "$root/daten-umzug" "$root/daten"
      moved=true
    fi
  fi
  printf '%s\n' "${parts[@]}" > "$root/aktuell.txt"
  rm -f "$root/vorher.txt"
  if [[ $system == macos ]]; then program=$root/teile/$shell/Einzelhandel-Live.app/Contents/MacOS/Einzelhandel-Live; else program=$root/teile/$shell/einzelhandel-live; fi
  ELECTRON_RUN_AS_NODE=1 "$program" "$root/teile/$game/app/einrichten.mjs" "$root" "$root/teile/$shell"
  # Erst jetzt ist am neuen Ort alles da.
  if [[ -n $old ]]; then
    remove_game "$old"
    if $moved; then rm -rf "${old:?}/daten"; fi
    rmdir "$old" 2> /dev/null || true
  fi
  echo "Fertig. Alles liegt hier: $root"
  if [[ $system == macos ]]; then echo "Starten kannst du das Spiel im Ordner Applications in deinem Benutzerordner."; else echo "Starten kannst du das Spiel im Startmenü."; fi
  if [[ -z ${EH_NICHT_STARTEN:-} ]]; then
    if [[ $system == macos ]]; then open "$root/teile/$shell/Einzelhandel-Live.app"; else (nohup "$program" --no-sandbox > /dev/null 2>&1 &); fi
  fi
}
main "$@"
