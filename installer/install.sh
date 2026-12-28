#!/usr/bin/env bash
# Installiert oder aktualisiert Einzelhandel-Live. An Leitstelle-Live wird nichts geändert:
# eigener Benutzer, eigene Ordner, eigener Dienst, eigene nginx-Datei.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
VERSION=$(cat "$HERE/VERSION")
APP=/opt/einzelhandel-live
CONF=/etc/einzelhandel-live
DATA=/var/lib/einzelhandel-live
SITE=/etc/nginx/sites-available/einzelhandel-live.conf
LINK=/etc/nginx/sites-enabled/einzelhandel-live.conf
ACME=/var/www/einzelhandel-live-acme
UNIT=einzelhandel-live
CLI=/usr/local/bin/einzelhandel-live

say() { echo "==> $*"; }
warn() { echo "ACHTUNG: $*" >&2; }
die() { echo "FEHLER: $*" >&2; exit 1; }
usage() {
  cat <<T
Einzelhandel-Live $VERSION installieren oder aktualisieren

  --domain NAME          Adresse des Spiels (Vorgabe: einzelhandel.leitstelle-live.de)
  --email ADRESSE        für das TLS-Zertifikat von Let's Encrypt
  --web-port PORT        Eigener Port, wenn davor schon ein Proxy mit TLS steht, z. B. 8096
  --no-nginx             nginx nicht einrichten. Das Spiel lauscht dann nur auf 127.0.0.1.
  --port PORT            Interner Port (Vorgabe: 8095)
  --leitstelle-api URL   Leitstelle-Live für die gemeinsame Anmeldung (Vorgabe: http://127.0.0.1:8080, wenn es hier läuft)
  --no-leitstelle        Gemeinsame Anmeldung abschalten
  --leitstelle-url URL   Adresse für den Link zum Hauptspiel (Vorgabe: https://leitstelle-live.de)
  --admin NAME           Ersten Admin anlegen. Das Passwort wird abgefragt oder kommt aus ADMIN_PASSWORD.

Bei einem Update bleiben alle Einstellungen, die du nicht angibst.
T
}

# --- Einstellungen: zuerst die gespeicherten, dann die vom Aufruf
DOMAIN=einzelhandel.leitstelle-live.de EMAIL='' PORT=8095 WEB_PORT='' NGINX=true API=auto GAME_URL=https://leitstelle-live.de ADMIN=''
if [[ -f $CONF/installer.conf ]]; then
  # shellcheck disable=SC1091
  . "$CONF/installer.conf"
fi
OLD_PORT=$PORT OLD_WEB_PORT=$WEB_PORT
while (($#)); do
  case $1 in
    --domain | --email | --web-port | --port | --leitstelle-api | --leitstelle-url | --admin) [[ -n ${2:-} ]] || die "Nach $1 fehlt ein Wert." ;;
  esac
  case $1 in
    --domain) DOMAIN=$2; shift ;;
    --email) EMAIL=$2; shift ;;
    --web-port) WEB_PORT=$2 NGINX=true; shift ;;
    --port) PORT=$2; shift ;;
    --leitstelle-api) API=$2; shift ;;
    --leitstelle-url) GAME_URL=$2; shift ;;
    --admin) ADMIN=$2; shift ;;
    --no-leitstelle) API='' ;;
    --no-nginx) NGINX=false ;;
    --help | -h) usage; exit 0 ;;
    *) usage >&2; die "Unbekannte Option: $1" ;;
  esac
  shift
done
is_port() { [[ $1 =~ ^[1-9][0-9]{3,4}$ ]] && (($1 >= 1024 && $1 <= 65535)); }
[[ $DOMAIN =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ ]] || die "Ungültige Domain: $DOMAIN"
is_port "$PORT" || die "Ungültiger Port: $PORT"
[[ -z $WEB_PORT ]] || { is_port "$WEB_PORT" && [[ $WEB_PORT != "$PORT" ]]; } || die "Ungültiger Port: $WEB_PORT"
[[ -z $EMAIL || $EMAIL =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]] || die "Ungültige E-Mail-Adresse."
[[ $API == auto || -z $API || $API =~ ^https?://[A-Za-z0-9.:/_-]+$ ]] || die "Ungültige Adresse: $API"
[[ $GAME_URL =~ ^https?://[A-Za-z0-9.:/_-]+$ ]] || die "Ungültige Adresse: $GAME_URL"

[[ $EUID == 0 ]] || die "Der Installer braucht root. Nutze sudo."
command -v systemctl > /dev/null || die "Der Installer braucht systemd."
case $(uname -m) in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) arch=$(uname -m) ;; esac
[[ $arch == "$(cat "$HERE/ARCH")" ]] || die "Dieses Paket ist für $(cat "$HERE/ARCH"), dieser Server ist $arch."
exec 9> /run/einzelhandel-live-install.lock
flock -n 9 || die "Der Installer läuft schon."

need=()
for pair in curl:curl runuser:util-linux ss:iproute2; do command -v "${pair%%:*}" > /dev/null || need+=("${pair##*:}"); done
if $NGINX; then command -v nginx > /dev/null || need+=(nginx); [[ -n $WEB_PORT ]] || command -v certbot > /dev/null || need+=(certbot); fi
if ((${#need[@]})); then
  command -v apt-get > /dev/null || die "Es fehlen Programme: ${need[*]}"
  say "Pakete installieren: ${need[*]}"
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "${need[@]}" > /dev/null
fi

UPDATE=false
[[ -L $APP/current ]] && UPDATE=true
is_free() { ! ss -Hltn "sport = :$1" | grep -q .; }
# Bei einem Update belegt das Spiel seine bisherigen Ports selbst.
if ! { $UPDATE && [[ $PORT == "$OLD_PORT" ]]; }; then is_free "$PORT" || die "Port $PORT ist schon belegt. Wähle mit --port einen anderen."; fi
if [[ -n $WEB_PORT ]] && ! { $UPDATE && [[ $WEB_PORT == "$OLD_WEB_PORT" ]]; }; then is_free "$WEB_PORT" || die "Port $WEB_PORT ist schon belegt. Wähle mit --web-port einen anderen."; fi

if [[ $API == auto ]]; then
  API=''
  # Nur nachsehen, ob das Hauptspiel hier läuft.
  if systemctl is-active --quiet leitstelle-live; then API=http://127.0.0.1:8080; say "Leitstelle-Live läuft auf diesem Server. Die gemeinsame Anmeldung ist an."
  else say "Leitstelle-Live läuft nicht auf diesem Server. Spieler legen eigene Konten an."; fi
fi

# --- Dateien
say "Version $VERSION ablegen"
getent passwd einzelhandel > /dev/null || useradd --system --user-group --home-dir "$DATA" --shell /usr/sbin/nologin einzelhandel
install -d -m 755 "$APP" "$APP/releases"
install -d -m 750 -o root -g einzelhandel "$CONF"
install -d -m 750 -o einzelhandel -g einzelhandel "$DATA"
TARGET=$APP/releases/$VERSION-$(date +%Y%m%d%H%M%S)
cp -r "$HERE" "$TARGET"
chown -R root:root "$TARGET"
chmod -R u=rwX,go=rX "$TARGET"

umask 027
SCHEME=https
if $NGINX && [[ -z $WEB_PORT && ! -s /etc/letsencrypt/live/$DOMAIN/fullchain.pem ]]; then SCHEME=http; fi
write_env() {
  # Eigene Zeilen des Betreibers bleiben stehen.
  local extra=''
  if [[ -f $CONF/.env ]]; then extra=$(grep -vE '^(#|$|HOST=|PORT=|DATA_DIR=|BASE_URL=|LEITSTELLE_API=|LEITSTELLE_URL=|UPDATE_DIR=)' "$CONF/.env" || true); fi
  {
    echo '# Einzelhandel-Live. Diese Zeilen schreibt der Installer, eigene Zeilen darunter bleiben erhalten.'
    printf 'HOST=127.0.0.1\nPORT=%s\nDATA_DIR=%s\nBASE_URL=%s://%s\nLEITSTELLE_API=%s\nLEITSTELLE_URL=%s\nUPDATE_DIR=/var/lib/einzelhandel-live-update\n' "$PORT" "$DATA" "$SCHEME" "$DOMAIN" "$API" "$GAME_URL"
    echo "${extra:-TZ=Europe/Berlin}"
  } > "$CONF/.env.neu"
  chown root:einzelhandel "$CONF/.env.neu"
  mv "$CONF/.env.neu" "$CONF/.env"
}

# --- Umschalten, bei einem Fehler zurück
SAFE='' OLD=''
if $UPDATE; then
  OLD=$(readlink "$APP/current")
  say "Dienst anhalten und Spielstand sichern"
  systemctl stop "$UNIT" || true
  name=$("$CLI" backup) || { systemctl start "$UNIT"; die "Die Sicherung ging nicht. Es bleibt bei der alten Version."; }
  SAFE=$CONF/vor-dem-update.db
  cp "$DATA/sicherungen/$name" "$SAFE"
  cp -p "$CONF/.env" "$CONF/.env.alt"
fi
write_env
install -m 644 "$TARGET/installer/templates/einzelhandel-live.service" "/etc/systemd/system/$UNIT.service"
install -m 755 "$TARGET/installer/bin/einzelhandel-live" "$CLI"
ln -sfn "$TARGET" "$APP/current"
systemctl daemon-reload
systemctl enable -q "$UNIT"
say "Dienst starten"
systemctl restart "$UNIT" || true
if ! "$CLI" healthy; then
  journalctl -u "$UNIT" -n 20 --no-pager >&2 || true
  systemctl stop "$UNIT" || true
  if [[ -n $OLD ]]; then
    ln -sfn "$OLD" "$APP/current"
    "$CLI" put-back "$SAFE"
    mv "$CONF/.env.alt" "$CONF/.env"
    install -m 644 "$OLD/installer/templates/einzelhandel-live.service" "/etc/systemd/system/$UNIT.service"
    install -m 755 "$OLD/installer/bin/einzelhandel-live" "$CLI"
    systemctl daemon-reload
    systemctl start "$UNIT" || true
    rm -f /etc/einzelhandel-live/vor-dem-update.db
    "$CLI" healthy || die "Weder die neue noch die alte Version startet. Siehe: einzelhandel-live logs"
    die "Die neue Version startet nicht. Die alte läuft wieder, mit dem Spielstand von vorhin."
  fi
  rm -f /opt/einzelhandel-live/current
  die "Das Spiel startet nicht. Die Meldungen stehen darüber."
fi
rm -f /etc/einzelhandel-live/.env.alt /etc/einzelhandel-live/vor-dem-update.db
if [[ -n $OLD ]]; then ln -sfn "$OLD" "$APP/previous"; fi
# Updates aus der Verwaltung: ein eigener Dienst, den nur eine leere Datei auslöst.
install -m 644 "$TARGET/installer/templates/einzelhandel-live-update.path" "$TARGET/installer/templates/einzelhandel-live-update.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q --now einzelhandel-live-update.path
printf 'DOMAIN=%q\nEMAIL=%q\nPORT=%q\nWEB_PORT=%q\nNGINX=%q\nAPI=%q\nGAME_URL=%q\n' "$DOMAIN" "$EMAIL" "$PORT" "$WEB_PORT" "$NGINX" "$API" "$GAME_URL" > "$CONF/installer.conf"
# Die drei neuesten Versionen behalten, dazu immer die laufende und die vorherige.
find "$APP/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -t- -k2 -r | tail -n +4 | while read -r old; do
  if [[ $APP/releases/$old != "$(readlink "$APP/current")" && $APP/releases/$old != "$(readlink "$APP/previous" || true)" ]]; then rm -rf "/opt/einzelhandel-live/releases/${old:?}"; fi
done

# --- nginx: eine eigene Datei. Nimmt nginx sie nicht an, kommt der alte Stand zurück.
ONLINE=false
write_site() {
  local tpl=$TARGET/installer/templates had=false
  if [[ -f $SITE ]]; then had=true; cp -p "$SITE" "$CONF/nginx-alt.conf"; fi
  sed -e "/@PROXY@/{
r $tpl/nginx-proxy.conf
d
}" "$tpl/$1" | sed -e "s/@DOMAIN@/$DOMAIN/g" -e "s/@PORT@/$PORT/g" -e "s/@WEB_PORT@/$WEB_PORT/g" > "$SITE"
  # Ohne IPv6 auf dem Server lehnt nginx diese Zeilen ab.
  if [[ ! -e /proc/net/if_inet6 ]]; then sed -i '/listen \[::\]/d' "$SITE"; fi
  chmod 644 "$SITE"
  ln -sfn "$SITE" "$LINK"
  if nginx -t 2> "$CONF/nginx.log"; then
    rm -f /etc/einzelhandel-live/nginx.log /etc/einzelhandel-live/nginx-alt.conf
    systemctl reload-or-restart nginx
    ONLINE=true
    return 0
  fi
  cat "$CONF/nginx.log" >&2
  rm -f /etc/einzelhandel-live/nginx.log
  if $had; then mv "$CONF/nginx-alt.conf" "$SITE"; else rm -f /etc/nginx/sites-available/einzelhandel-live.conf /etc/nginx/sites-enabled/einzelhandel-live.conf; fi
  warn "nginx nimmt die Einrichtung nicht an, die alte gilt weiter. Das Spiel läuft auf http://127.0.0.1:$PORT."
  return 1
}
if $NGINX; then
  if grep -lsE "server_name[^;]*[[:space:]]${DOMAIN//./\\.}[[:space:];]" /etc/nginx/sites-enabled/* /etc/nginx/conf.d/*.conf | grep -vxF "$LINK" | grep -q .; then
    warn "Für $DOMAIN gibt es schon eine andere nginx-Datei. Ich lasse sie, wie sie ist. Leite sie an http://127.0.0.1:$PORT weiter und starte den Installer mit --no-nginx, siehe docs/EINBINDUNG.md."
  elif [[ -n $WEB_PORT ]]; then
    say "nginx auf Port $WEB_PORT einrichten"
    write_site nginx-port.conf || true
  else
    say "nginx für $DOMAIN einrichten"
    install -d -m 755 "$ACME"
    if [[ -s /etc/letsencrypt/live/$DOMAIN/fullchain.pem ]]; then write_site nginx-https.conf || true
    elif write_site nginx-http.conf; then
      if [[ -z $EMAIL ]]; then warn "Ohne --email gibt es kein TLS-Zertifikat. Starte den Installer noch einmal mit --email deine@adresse."
      elif certbot certonly --webroot -w "$ACME" -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email --non-interactive --keep-until-expiring --deploy-hook 'systemctl reload nginx'; then
        if write_site nginx-https.conf; then SCHEME=https; write_env; systemctl restart "$UNIT"; "$CLI" healthy || warn "Das Spiel antwortet nach dem Neustart nicht. Siehe: einzelhandel-live logs"; fi
      else warn "Das Zertifikat ging nicht. Zeigt $DOMAIN im DNS schon auf diesen Server? Danach den Installer einfach noch einmal starten."; fi
    fi
  fi
fi

if [[ -n $ADMIN ]]; then "$CLI" create-admin "$ADMIN" || warn "Der Admin wurde nicht angelegt. Noch einmal: sudo einzelhandel-live create-admin $ADMIN"
elif ! "$CLI" has-admin; then warn "Es gibt noch keinen Admin. Lege einen an: sudo einzelhandel-live create-admin DEIN_NAME"; fi

say "Einzelhandel-Live $VERSION läuft."
if $ONLINE; then echo "    Spiel:      $SCHEME://$DOMAIN"; echo "    Verwaltung: $SCHEME://$DOMAIN/admin"; fi
if $ONLINE && [[ -n $WEB_PORT ]]; then echo "    Dein Proxy leitet https://$DOMAIN an Port $WEB_PORT dieses Servers weiter."; fi
echo "    Intern:     http://127.0.0.1:$PORT"
echo "    Befehle:    einzelhandel-live help"
