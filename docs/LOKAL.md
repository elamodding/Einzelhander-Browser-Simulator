# Die App für den eigenen Rechner

Einzelhandel-Live gibt es als App mit eigenem Fenster. Spiel, Spielstand und die Karte von Sachsen liegen komplett auf deinem Rechner. Internet braucht nur die Suche nach Updates. Administratorrechte und Passwort brauchst du nicht.

## Installieren

**Windows 10 oder 11 (64 Bit):** Lade [Einzelhandel-Live-Setup.exe](https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/Einzelhandel-Live-Setup.exe) herunter und starte sie. Meldet sich Windows mit „Der Computer wurde durch Windows geschützt“, klicke auf „Weitere Informationen“ und „Trotzdem ausführen“. Die Meldung kommt, weil die Datei nicht signiert ist. Danach liegt das Spiel auf dem Desktop und im Startmenü.

**macOS und Linux:** Öffne ein Terminal und füge das ein:

```bash
curl -fsSL https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/einzelhandel-live-installieren.sh | bash
```

Am Mac liegt das Spiel danach in `Applications` in deinem Benutzerordner, unter Linux im Startmenü.

**Du hast schon Version 0.2.0?** Schließe sie und installiere die App wie oben. Sie übernimmt deinen Spielstand und räumt die alte Fassung weg. Das Update im Spiel schafft diesen einen Schritt nicht.

## Spielen

Beim ersten Start gibst du nur einen Namen ein. Du bist auf deinem Rechner auch Admin und erreichst die Verwaltung über den Knopf oben. Mit F11 wechselst du ins Vollbild. Schließt du das Fenster, ist das Spiel beendet.

Andere Programme und Rechner kommen nicht an das Spiel heran. Dein Spielstand ist unabhängig vom Spiel im Internet.

## Updates

Das Spiel sucht beim Start und danach alle sechs Stunden nach einer neuen Version. Gibt es eine, erscheint oben ein Hinweis. Mit „Jetzt aktualisieren“ lädt es, was sich geändert hat, startet neu und macht mit deinem Spielstand weiter. Startet die neue Version nicht, läuft wieder die alte. Selbst suchen kannst du, wenn du oben auf deinen Namen klickst.

Geht das einmal nicht, installiere das Spiel noch einmal wie oben. Dein Spielstand bleibt.

## Wo alles liegt

| System | Ordner |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Einzelhandel-Live` |
| macOS | `~/Library/Application Support/Einzelhandel-Live` |
| Linux | `~/.local/share/einzelhandel-live` |

Im Ordner `daten` darin liegen Spielstand und tägliche Sicherungen.

## Entfernen

Beende das Spiel. Unter Windows entfernst du es in den Einstellungen unter „Apps“. Unter macOS und Linux rufst du das auf:

```bash
curl -fsSL https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/einzelhandel-live-installieren.sh | bash -s entfernen
```

Der Spielstand bleibt liegen, bis du den Ordner von oben löschst. Windows fragt danach.
