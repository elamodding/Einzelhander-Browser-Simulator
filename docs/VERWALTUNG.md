# Verwaltung

Erreichbar unter `/admin`. Mit einem Leitstelle-Live-Konto meldest du dich zuerst im Spiel an und öffnest dann `/admin`.

| Seite | Wofür | Wer |
| --- | --- | --- |
| Übersicht | Spieler, Märkte, Aufträge, Zustand des Servers | Moderator, Admin |
| Spieler | Nachricht, Sperre. Admins ändern auch Guthaben, Erfahrung, Rolle und Passwort oder löschen das Konto. | Moderator, Admin |
| Märkte | Märkte ändern, ausblenden und anlegen, nur innerhalb von Sachsen | Admin |
| Inhalte und Einstellungen | Startguthaben, Tempo, Vergütung, Registrierung, Wartungsmodus, Impressum. Dazu Aufträge, Fahrzeuge, Waren, Großlager und Saisons. | Admin |
| Events | Zeitraum mit mehr oder weniger Umsatz | Admin |
| Protokoll und Sicherungen | Wer was geändert hat, Sicherung anlegen | Admin |

- Änderungen gelten sofort, ohne Neustart. Jede Seite unter „Inhalte“ lässt sich auf die Vorgabe zurücksetzen.
- Updates überschreiben deine Änderungen nicht.
- Eine Sicherung zurückspielen geht nur auf dem Server: `sudo einzelhandel-live restore NAME`
- Es gibt keine Anmeldung mit zweitem Faktor. Nimm für Admins ein langes, eigenes Passwort.
