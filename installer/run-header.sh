#!/usr/bin/env bash
# Einzelhandel-Live @VERSION@ – selbstentpackender Installer
# Aufruf: sudo bash einzelhandel-live-installer-@VERSION@.run [--help]
set -euo pipefail
SKIP=@LINES@
EXPECTED=@SHA256@
FILE=${BASH_SOURCE[0]}

ACTUAL=$(tail -n +"$SKIP" "$FILE" | sha256sum | cut -d' ' -f1)
if [[ $ACTUAL != "$EXPECTED" ]]; then
  echo "FEHLER: Die Datei ist beschädigt (Prüfsumme stimmt nicht). Bitte lade sie erneut hoch." >&2
  exit 1
fi
WORK=$(mktemp -d "${TMPDIR:-/tmp}/einzelhandel-live.XXXXXX")
trap 'rm -rf "${WORK:?}"' EXIT
tail -n +"$SKIP" "$FILE" | tar -xzf - -C "$WORK"
bash "$WORK/release/installer/install.sh" "$@"
exit 0
