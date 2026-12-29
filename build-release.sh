#!/usr/bin/env bash
# Baut alles und legt den Installer für Server nach dist/einzelhandel-live-installer-<version>.run
# Voraussetzung: Node.js 22.18 oder neuer.
# Optionen: --skip-tests  Tests nicht ausführen
#           --app         Auch die App für Windows, macOS und Linux bauen (braucht nsis)
#           --arch arm64  Paket für ARM-Server (Vorgabe x64)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
NODE=22.24.0 # Diese Node-Version steckt im Paket, der Server braucht kein eigenes Node.
VERSION=$(tr -d '[:space:]' < VERSION)
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.]+)?$ ]] || { echo "Ungültige Version in VERSION: $VERSION" >&2; exit 1; }
TESTS=true ARCH=x64 APP=false
while (($#)); do
  case $1 in
    --skip-tests) TESTS=false ;;
    --app) APP=true ;;
    --arch) ARCH=${2:-}; shift ;;
    *) echo "Unbekannte Option: $1" >&2; exit 2 ;;
  esac
  shift
done
[[ $ARCH == x64 || $ARCH == arm64 ]] || { echo "Es gibt nur x64 und arm64." >&2; exit 2; }
for tool in node npm curl tar xz sha256sum; do command -v "$tool" > /dev/null || { echo "Benötigtes Programm fehlt: $tool" >&2; exit 1; }; done

STAGE=$(mktemp -d)
trap 'rm -rf "${STAGE:?}"' EXIT

echo "==> [1/4] Oberfläche bauen"
(cd web && npm ci --no-audit --no-fund --silent && npm run build)

if $TESTS; then
  echo "==> [2/4] Server prüfen"
  npm ci --no-audit --no-fund --silent
  npm run typecheck
  npm test
else echo "==> [2/4] Tests übersprungen"; fi

CACHE=.cache/node-v$NODE
mkdir -p "$CACHE" dist
fetch_node() { # System wie bei nodejs.org, z. B. linux-x64. Die Prüfsummen liegen im Repository, damit ein getauschter Download auffällt.
  local file sum
  file=node-v$NODE-$1.tar.xz
  [[ -f $CACHE/$file ]] || { curl -fsSL --retry 4 -o "$CACHE/$file.teil" "https://nodejs.org/dist/v$NODE/$file"; mv "$CACHE/$file.teil" "$CACHE/$file"; }
  sum=$(grep -F "  $file" installer/node-pruefsummen.txt | cut -d' ' -f1)
  [[ -n $sum && $(sha256sum "$CACHE/$file" | cut -d' ' -f1) == "$sum" ]] || { echo "Die Prüfsumme von $CACHE/$file stimmt nicht. Lösche die Datei und starte neu." >&2; exit 1; }
  mkdir -p "$2"
  tar -xJf "$CACHE/$file" -C "$2" --strip-components=1 "node-v$NODE-$1/bin/node" "node-v$NODE-$1/LICENSE"
  mv "$2/bin/node" "$2/node"
  rmdir "$2/bin"
  mv "$2/LICENSE" "$2/LICENSE-node"
}
content() { # Was in jedem Paket steckt
  mkdir -p "$1/server" "$1/web"
  cp -r server/src "$1/server/src"
  cp -r data docs "$1/"
  cp -r web/dist "$1/web/dist"
  cp VERSION CHANGELOG.md INSTALL.md README.md package.json "$1/"
}
finish() { (cd dist && sha256sum "$1" > "$1.sha256"); echo "Fertig: dist/$1 ($(du -h "dist/$1" | cut -f1))"; }
echo "$VERSION" > dist/einzelhandel-live-version.txt
cp CHANGELOG.md dist/einzelhandel-live-aenderungen.md

if $APP; then
  echo "==> [3/4] App für Windows, macOS und Linux"
  command -v makensis > /dev/null || { echo "Benötigtes Programm fehlt: makensis (Paket nsis)" >&2; exit 1; }
  (cd app && npm ci --no-audit --no-fund --silent)
  node app/bauen.mjs
  cp app/installieren.sh dist/einzelhandel-live-installieren.sh
else echo "==> [3/4] App übersprungen (--app)"; fi

echo "==> [4/4] Installer für Server ($ARCH)"
R=$STAGE/release
fetch_node "linux-$ARCH" "$R/bin"
content "$R"
cp -r installer "$R/"
echo "$ARCH" > "$R/ARCH"
PAYLOAD=$STAGE/payload.tar.gz
tar -C "$STAGE" --owner=0 --group=0 -czf "$PAYLOAD" release
SUFFIX=$([[ $ARCH == x64 ]] || echo "-$ARCH")
NAME=einzelhandel-live-installer-$VERSION$SUFFIX.run
LINES=$(($(wc -l < installer/run-header.sh) + 1))
SHA=$(sha256sum "$PAYLOAD" | cut -d' ' -f1)
sed -e "s/@VERSION@/$VERSION/g" -e "s/@LINES@/$LINES/" -e "s/@SHA256@/$SHA/" installer/run-header.sh > "dist/$NAME"
cat "$PAYLOAD" >> "dist/$NAME"
chmod +x "dist/$NAME"
finish "$NAME"
