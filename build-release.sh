#!/usr/bin/env bash
# Baut alles und erzeugt eine einzige Installer-Datei: dist/einzelhandel-live-installer-<version>.run
# Voraussetzung: Node.js 22.18 oder neuer.
# Optionen: --skip-tests  Tests nicht ausführen
#           --arch arm64  Paket für ARM-Server (Vorgabe x64)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
NODE=22.24.0 # Diese Node-Version steckt im Paket, der Server braucht kein eigenes Node.
VERSION=$(tr -d '[:space:]' < VERSION)
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+([-.][0-9A-Za-z.]+)?$ ]] || { echo "Ungültige Version in VERSION: $VERSION" >&2; exit 1; }
TESTS=true ARCH=x64
while (($#)); do
  case $1 in
    --skip-tests) TESTS=false ;;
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

echo "==> [3/4] Node.js $NODE für $ARCH holen und prüfen"
CACHE=.cache/node-v$NODE
FILE=node-v$NODE-linux-$ARCH.tar.xz
mkdir -p "$CACHE" dist
[[ -f $CACHE/$FILE ]] || { curl -fsSL --retry 4 -o "$CACHE/$FILE.teil" "https://nodejs.org/dist/v$NODE/$FILE"; mv "$CACHE/$FILE.teil" "$CACHE/$FILE"; }
# Die Prüfsummen liegen im Repository, damit ein getauschter Download auffällt.
SUM=$(grep -F "  $FILE" installer/node-pruefsummen.txt | cut -d' ' -f1)
[[ -n $SUM && $(sha256sum "$CACHE/$FILE" | cut -d' ' -f1) == "$SUM" ]] || { echo "Die Prüfsumme von $CACHE/$FILE stimmt nicht. Lösche die Datei und starte neu." >&2; exit 1; }

echo "==> [4/4] Installer-Datei erzeugen"
R=$STAGE/release
mkdir -p "$R/server" "$R/web" "$R/bin" "$STAGE/node"
tar -xJf "$CACHE/$FILE" -C "$STAGE/node" --strip-components=1 "node-v$NODE-linux-$ARCH/bin/node" "node-v$NODE-linux-$ARCH/LICENSE"
cp "$STAGE/node/bin/node" "$R/bin/node"
cp "$STAGE/node/LICENSE" "$R/bin/LICENSE-node"
cp -r server/src "$R/server/src"
cp -r data installer docs "$R/"
cp -r web/dist "$R/web/dist"
cp VERSION CHANGELOG.md INSTALL.md README.md package.json "$R/"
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
(cd dist && sha256sum "$NAME" > "$NAME.sha256")
echo "Fertig: dist/$NAME ($(du -h "dist/$NAME" | cut -f1))"
