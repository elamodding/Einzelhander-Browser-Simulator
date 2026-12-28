# Einbindung in Leitstelle-Live

Leitstelle-Live bleibt unverändert: kein Code, keine Datenbank, keine Einstellung, kein Neustart. Einzelhandel-Live läuft daneben als eigener Dienst unter eigener Adresse.

## Adresse

1. DNS: `einzelhandel.leitstelle-live.de` zeigt auf den Server.
2. Installer starten, siehe [INSTALL.md](../INSTALL.md). Er legt eine eigene nginx-Datei nur für diese Adresse an.

Gibt es für die Adresse schon eine nginx-Datei, lässt der Installer sie in Ruhe. Leite sie selbst an `http://127.0.0.1:8095` weiter und starte den Installer mit `--no-nginx`. Die Vorlage dafür ist `installer/templates/nginx-proxy.conf`.

## Gemeinsame Anmeldung

Spieler melden sich mit Namen und Passwort von Leitstelle-Live an. Beim ersten Mal entsteht ihr Konto hier von selbst.

So geht es: Der Server gibt die Eingabe einmal an die vorhandene Anmeldung von Leitstelle-Live auf demselben Server weiter (`POST /api/v1/auth/login`), liest Nummer und Namen des Kontos und meldet sich sofort wieder ab. Das Passwort wird nicht gespeichert. Rechte werden nicht übernommen: Ein Admin dort ist hier zuerst ein normaler Spieler.

- An: Der Installer findet Leitstelle-Live auf demselben Server. Sonst mit `--leitstelle-api http://127.0.0.1:8080`.
- Aus: `--no-leitstelle`

Ohne die gemeinsame Anmeldung legen Spieler ein eigenes Konto an.

Zum Admin wird ein Leitstelle-Live-Konto so, nachdem es sich einmal angemeldet hat:

```bash
sudo einzelhandel-live make-admin NAME
```

## Links

Einzelhandel-Live verlinkt oben auf Leitstelle-Live (`--leitstelle-url`). Der Weg in die andere Richtung wäre ein Link auf `https://einzelhandel.leitstelle-live.de`. Weil am Hauptspiel nichts geändert werden soll, ist er nicht eingebaut.

## Wenn sich Leitstelle-Live ändert

Ändert sich dort die Anmeldung, geht hier nur die gemeinsame Anmeldung nicht mehr. Wer schon angemeldet ist, spielt weiter, eigene Konten sind nicht betroffen.
