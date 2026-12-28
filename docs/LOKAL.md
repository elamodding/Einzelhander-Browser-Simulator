# Auf dem eigenen Rechner spielen

Das Spiel läuft auch ohne Server, direkt auf deinem Rechner und im Browser. Es braucht keine Administratorrechte. Internet braucht es für neue Kartenbilder und für Updates.

## Installieren

**Windows 10 oder 11:** Lade [Einzelhandel-Live-installieren.cmd](https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/Einzelhandel-Live-installieren.cmd) herunter und doppelklicke die Datei. Meldet sich Windows mit „Der Computer wurde durch Windows geschützt“, klicke auf „Weitere Informationen“ und „Trotzdem ausführen“. Die Meldung kommt, weil die Datei nicht signiert ist. Danach liegt das Spiel auf dem Desktop und im Startmenü.

**macOS und Linux:** Öffne ein Terminal und füge das ein:

```bash
curl -fsSL https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/einzelhandel-live-installieren.sh | bash
```

Am Mac liegt das Spiel danach in `Applications` in deinem Benutzerordner, unter Linux im Startmenü.

## Spielen

Beim Start öffnen sich ein kleines Fenster und das Spiel im Browser. Lass das Fenster offen, solange du spielst. Du gibst nur einen Namen ein, ein Passwort gibt es nicht. Du bist auf deinem Rechner auch Admin und erreichst die Verwaltung über den Knopf oben.

Das Spiel ist nur auf diesem Rechner erreichbar, nicht im Netzwerk. Dein Spielstand ist unabhängig vom Spiel im Internet.

## Updates

Das Spiel sucht beim Start und danach alle sechs Stunden nach einer neuen Version. Gibt es eine, erscheint oben ein Hinweis. Mit „Jetzt aktualisieren“ lädt es sie, prüft sie, startet neu und macht mit deinem Spielstand weiter. Startet die neue Version nicht, läuft wieder die alte. Selbst suchen kannst du, wenn du oben auf deinen Namen klickst.

Geht das einmal nicht, starte den Installer noch einmal. Er holt die neueste Version, dein Spielstand bleibt.

## Wo alles liegt

| System | Ordner |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Einzelhandel-Live` |
| macOS | `~/Library/Application Support/Einzelhandel-Live` |
| Linux | `~/.local/share/einzelhandel-live` |

Im Ordner `daten` darin liegen Spielstand und tägliche Sicherungen.

## Entfernen

Beende das Spiel. Unter Windows löschst du den Ordner von oben und die beiden Verknüpfungen. Am Mac rufst du `~/Applications/Einzelhandel-Live.command entfernen` auf, unter Linux `~/.local/bin/einzelhandel-live entfernen`. Der Spielstand bleibt dabei liegen, bis du den Ordner löschst.
