#!/usr/bin/env bash
# Prüft Installer und Updates auf einem Wegwerf-Server mit systemd. Installiert und entfernt das Spiel wirklich, also nur zum Testen.
# Aufruf: sudo bash installer/pruefen.sh dist
set -euo pipefail
DIST=$(cd "$1" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
[[ ! -e /opt/einzelhandel-live && ! -e /var/lib/einzelhandel-live ]] || { echo "Hier ist das Spiel schon installiert. Ich breche ab." >&2; exit 1; }
VERSION=$(cat "$DIST/einzelhandel-live-version.txt")
RUN=$DIST/einzelhandel-live-installer-$VERSION.run
W=$(mktemp -d); chmod 755 "$W"
fail() { echo "FEHLGESCHLAGEN: $*" >&2; journalctl -u einzelhandel-live -u einzelhandel-live-update -n 60 --no-pager >&2 || true; exit 1; }

make() { # Nachgestelltes Release: Version, danach ein Befehl, der den Inhalt ändert
  local v=$1 n=einzelhandel-live-installer-$1.run; shift
  mkdir -p "$W/www/download/v$v"
  echo "$v" > "$W/pack/release/VERSION"
  "$@"
  tar -C "$W/pack" -czf "$W/p.tgz" release
  sed -e "s/@VERSION@/$v/g" -e "s/@LINES@/$(($(wc -l < "$HERE/run-header.sh") + 1))/" -e "s/@SHA256@/$(sha256sum "$W/p.tgz" | cut -d' ' -f1)/" "$HERE/run-header.sh" > "$W/www/download/v$v/$n"
  cat "$W/p.tgz" >> "$W/www/download/v$v/$n"
  (cd "$W/www/download/v$v" && sha256sum "$n" > "$n.sha256")
}
mkdir -p "$W/pack" "$W/www/latest/download"
tail -n +"$(sed -n 's/^SKIP=//p' "$RUN" | head -1)" "$RUN" | tar -xz -C "$W/pack"
make 99.0.0 true
# shellcheck disable=SC2016
make 99.1.0 sh -c 'echo "throw new Error(\"absichtlich kaputt\")" > "$0"' "$W/pack/release/server/src/main.ts"
publish() { echo "$1" > "$W/www/latest/download/einzelhandel-live-version.txt"; printf '# Änderungen\n\n## %s\n\n- Testneuerung\n' "$1" > "$W/www/latest/download/einzelhandel-live-aenderungen.md"; }
publish "$VERSION"
(cd "$W/www" && exec python3 -m http.server 8399 --bind 127.0.0.1 > /dev/null 2>&1) &
trap 'kill %1 2> /dev/null || true' EXIT

ADMIN_PASSWORD=test-passwort-1 bash "$RUN" --web-port 8096 --no-leitstelle --admin Boss
echo 'UPDATE_URL=http://127.0.0.1:8399' >> /etc/einzelhandel-live/.env
einzelhandel-live restart
api() { # über nginx, wie ein Browser hinter einem Proxy
  local data=()
  [[ $1 == GET ]] || data=(-d "${3:-{\}}")
  curl -sS --noproxy '*' -D "$W/kopf" -H "Cookie: $(cat "$W/cookie" 2> /dev/null || true)" -X "$1" -H 'Host: einzelhandel.leitstelle-live.de' -H 'Origin: https://einzelhandel.leitstelle-live.de' -H 'X-Einzelhandel: 1' -H 'Content-Type: application/json' "${data[@]}" "http://127.0.0.1:8096/api/v1$2"
}
until_has() { # Was, Pfad, erwarteter Text
  for _ in {1..90}; do if api GET "$2" 2> /dev/null | grep -qF "$3"; then echo "ok  $1"; return; fi; sleep 1; done
  api GET "$2" >&2 || true
  fail "$1"
}
# Das Sitzungscookie ist „Secure“, das legt curl über http nicht ab. Deshalb von Hand.
login() { api POST /auth/login '{"name":"Boss","password":"test-passwort-1"}' > /dev/null; sed -n 's/^[Ss]et-[Cc]ookie: \([^;]*\);.*/\1/p' "$W/kopf" > "$W/cookie"; [[ -s $W/cookie ]] || fail "Die Anmeldung geht nicht"; }
login
until_has "Installiert, nginx und Anmeldung gehen" /admin/updates "\"art\":\"server\",\"version\":\"$VERSION\""

publish 99.0.0
api POST /admin/updates/suchen > /dev/null
until_has "Update mit Neuerungen gefunden" /admin/updates 'Testneuerung'
api POST /admin/updates > /dev/null
until_has "Update aus der Verwaltung läuft" /health '"version":"99.0.0"'
until_has "Verwaltung meldet den Abschluss" /admin/updates '"laeuft":false,"stand":"","fehler":""'
grep -q '^UPDATE_URL=' /etc/einzelhandel-live/.env || fail "Eigene Einstellungen sind weg"

publish 99.1.0
api POST /admin/updates/suchen > /dev/null
api POST /admin/updates > /dev/null
until_has "Kaputtes Update wird zurückgenommen" /admin/updates 'Version 99.1.0 ließ sich nicht einspielen'
until_has "Die alte Version läuft weiter" /health '"version":"99.0.0"'
[[ ! -e /var/lib/einzelhandel-live/update-auftrag ]] || fail "Der Auftrag liegt noch da"
systemctl is-active --quiet einzelhandel-live-update.path || fail "Der Updatedienst wartet nicht mehr"

einzelhandel-live rollback
until_has "Zurück auf $VERSION" /health "\"version\":\"$VERSION\""
einzelhandel-live uninstall --purge
for path in /opt/einzelhandel-live /etc/einzelhandel-live /var/lib/einzelhandel-live /var/lib/einzelhandel-live-update /etc/nginx/sites-available/einzelhandel-live.conf /etc/systemd/system/einzelhandel-live-update.path; do [[ ! -e $path ]] || fail "$path ist noch da"; done
echo "Alles bestanden."
