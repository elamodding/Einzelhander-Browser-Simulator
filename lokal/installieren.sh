#!/usr/bin/env bash
# Installiert Einzelhandel-Live auf dem eigenen Rechner (macOS oder Linux), ohne root.
# Noch einmal gestartet, holt es die neueste Version. Spielstände bleiben.
set -euo pipefail
URL=${EH_UPDATE_URL:-https://github.com/elamodding/Einzelhander-Browser-Simulator/releases}
die() { echo "FEHLER: $*" >&2; exit 1; }
main() {
  local system arch root version file work
  [[ $EUID != 0 || -n ${EH_ORDNER:-} ]] || die "Starte das bitte ohne sudo, als normaler Benutzer."
  case $(uname -s) in
    Darwin) system=macos root="$HOME/Library/Application Support/Einzelhandel-Live" ;;
    Linux) system=linux root="$HOME/.local/share/einzelhandel-live" ;;
    *) die "Hier läuft nur macOS oder Linux. Für Windows gibt es Einzelhandel-Live-installieren.cmd." ;;
  esac
  root=${EH_ORDNER:-$root}
  case $(uname -m) in x86_64) arch=x64 ;; arm64 | aarch64) arch=arm64 ;; *) die "Diesen Prozessor kenne ich nicht: $(uname -m)" ;; esac
  version=$(curl -fsSL "$URL/latest/download/einzelhandel-live-version.txt") || die "GitHub ist nicht erreichbar."
  [[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Unerwartete Antwort von GitHub."
  mkdir -p "$root/app"
  if [[ ! -d $root/app/$version ]]; then
    file=einzelhandel-live-lokal-$version-$system-$arch.tar.gz
    work=$(mktemp -d "$root/app/.laden.XXXXXX")
    echo "Version $version wird geladen …"
    curl -fL --progress-bar -o "$work/$file" "$URL/download/v$version/$file"
    curl -fsSL -o "$work/$file.sha256" "$URL/download/v$version/$file.sha256"
    (cd "$work" && if command -v sha256sum > /dev/null; then sha256sum -c --status "$file.sha256"; else shasum -a 256 -c --status "$file.sha256"; fi) || die "Der Download ist beschädigt. Versuche es noch einmal."
    tar -xf "$work/$file" -C "$work"
    mv "$work/einzelhandel-live" "$root/app/$version"
    rm -rf "${work:?}"
  fi
  echo "$version" > "$root/aktuell.txt"
  "$root/app/$version/bin/node" "$root/app/$version/lokal/start.mjs" einrichten
  if [[ $system == macos ]]; then echo "Fertig. Du findest das Spiel hier: $HOME/Applications/Einzelhandel-Live.command."; else echo "Fertig. Du findest das Spiel im Startmenü, im Terminal heißt es einzelhandel-live."; fi
  if [[ -z ${EH_NICHT_STARTEN:-} ]]; then exec "$root/app/$version/bin/node" "$root/app/$version/lokal/start.mjs"; fi
}
main "$@"
