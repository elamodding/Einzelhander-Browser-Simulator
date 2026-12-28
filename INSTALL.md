# Installation auf einem Server

Zum Spielen auf dem eigenen Rechner siehe [docs/LOKAL.md](docs/LOKAL.md).

## Voraussetzungen

- Debian 12 oder neuer, oder Ubuntu 22.04 oder neuer, mit systemd und root-Zugang, 64 Bit (x64, auf Wunsch arm64)
- etwa 500 MB Platz und 300 MB freier Arbeitsspeicher
- ein DNS-Eintrag (A und falls vorhanden AAAA) für `einzelhandel.leitstelle-live.de` auf den Server

Node.js steckt im Paket. Das Spiel darf auf demselben Server wie Leitstelle-Live laufen und ändert dort nichts.

## Installieren

Lade die `.run`-Datei aus dem Release auf den Server und starte sie:

```bash
sudo bash einzelhandel-live-installer-0.3.0.run --email deine@adresse.de --admin DeinName
```

Der Installer fragt nach dem Passwort für den Admin, richtet Dienst, nginx und TLS ein und sagt am Ende, wo das Spiel läuft. Läuft Leitstelle-Live auf demselben Server, schaltet er die gemeinsame Anmeldung ein.

**Steht vor deinem Server schon ein Proxy mit TLS?** Dann bekommt das Spiel einen eigenen Port:

```bash
sudo bash einzelhandel-live-installer-0.3.0.run --web-port 8096 --admin DeinName
```

Der Proxy leitet `https://einzelhandel.leitstelle-live.de` an diesen Port weiter und muss `Host` und `X-Forwarded-For` mitgeben. Gib den Port in der Firewall nur für den Proxy frei.

Alle Optionen zeigt `--help`.

## Aktualisieren

Am einfachsten unter `/admin` auf der Seite „Updates“, dort lassen sich auch nächtliche Updates einschalten. Oder auf dem Server:

```bash
sudo einzelhandel-live update
```

Das holt die neueste Version von GitHub und spielt sie ein. Die Seite „Updates“ gibt es ab 0.3.0. Von 0.1.0 aus, oder ohne Zugang zu GitHub, startest du stattdessen die neue `.run`-Datei ohne Optionen.

Einstellungen und Spielstände bleiben. Vorher entsteht eine Sicherung. Startet die neue Version nicht, läuft danach wieder die alte mit dem Spielstand von vorher.

## Betrieb

| Befehl | Zweck |
| --- | --- |
| `einzelhandel-live status` | Version, Dienst, Erreichbarkeit |
| `sudo einzelhandel-live update` | Neueste Version einspielen |
| `sudo einzelhandel-live logs` | Meldungen mitlesen |
| `sudo einzelhandel-live backup` | Sicherung anlegen |
| `sudo einzelhandel-live restore NAME` | Sicherung zurückspielen |
| `sudo einzelhandel-live create-admin NAME` | Admin anlegen oder Passwort neu setzen |
| `sudo einzelhandel-live make-admin NAME` | Vorhandenen Spieler zum Admin machen |
| `sudo einzelhandel-live rollback` | Vorherige Version |
| `sudo einzelhandel-live uninstall` | Entfernen, Spielstände bleiben |

Jeden Tag entsteht eine Sicherung in `/var/lib/einzelhandel-live/sicherungen`, die letzten 14 bleiben. Kopiere sie regelmäßig auf ein anderes Gerät.

## Was der Installer anlegt

| Ort | Inhalt |
| --- | --- |
| `/opt/einzelhandel-live` | Programm, die letzten Versionen |
| `/etc/einzelhandel-live` | Einstellungen |
| `/var/lib/einzelhandel-live` | Datenbank, Sicherungen, Kartenbilder |
| `/etc/systemd/system/einzelhandel-live.service` | Dienst |
| `/etc/systemd/system/einzelhandel-live-update.*` | Dienst für Updates aus der Verwaltung |
| `/var/lib/einzelhandel-live-update` | Stand des letzten Updates |
| `/etc/nginx/sites-available/einzelhandel-live.conf` | nginx, nur für die eigene Domain |
| `/usr/local/bin/einzelhandel-live` | Serverbefehl |

Dazu kommen der Benutzer `einzelhandel` und das Zertifikat bei Let's Encrypt. nginx wird nach einer geprüften Änderung neu geladen, laufende Verbindungen bleiben bestehen.

## Vor dem Öffnen

Trage unter `/admin` bei „Inhalte und Einstellungen“ die Adressen von Impressum und Datenschutz ein.
