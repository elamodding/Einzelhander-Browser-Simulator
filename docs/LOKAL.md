# Die App für den eigenen Rechner

Einzelhandel-Live gibt es als App mit eigenem Fenster. Spiel, Spielstand und die Karte von Sachsen liegen komplett auf deinem Rechner. Internet braucht nur die Suche nach Updates. Administratorrechte und Passwort brauchst du nicht.

## Installieren

**Windows 10 oder 11 (64 Bit):** Lade [Einzelhandel-Live-Setup.exe](https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/Einzelhandel-Live-Setup.exe) herunter und starte sie. Meldet sich Windows mit „Der Computer wurde durch Windows geschützt“, klicke auf „Weitere Informationen“ und „Trotzdem ausführen“. Die Meldung kommt, weil die Datei nicht signiert ist. Das Setup fragt nach dem Ordner. Danach findest du das Spiel auf dem Desktop und im Startmenü.

**macOS und Linux:** Öffne ein Terminal und füge das ein:

```bash
curl -fsSL https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/einzelhandel-live-installieren.sh | bash
```

Der Installer fragt nach dem Ordner, mit Enter nimmst du den vorgeschlagenen. Am Mac startest du das Spiel danach in `Applications` in deinem Benutzerordner, unter Linux im Startmenü.

**Du hast schon Version 0.2.0?** Schließe sie und installiere die App wie oben. Sie übernimmt deinen Spielstand und räumt die alte Fassung weg. Das Update im Spiel schafft diesen einen Schritt nicht.

## Spielen

Beim ersten Start gibst du nur einen Namen ein. Du bist auf deinem Rechner auch Admin und erreichst die Verwaltung über den Knopf oben. Mit F11 wechselst du ins Vollbild. Schließt du das Fenster, ist das Spiel beendet.

Andere Programme und Rechner kommen nicht an das Spiel heran. Dein Spielstand ist unabhängig vom Spiel im Internet.

## Updates

Das Spiel sucht beim Start und danach alle sechs Stunden nach einer neuen Version. Gibt es eine, erscheint oben ein Hinweis. Mit „Jetzt aktualisieren“ lädt es, was sich geändert hat, startet neu und macht mit deinem Spielstand weiter. Startet die neue Version nicht, läuft wieder die alte. Selbst suchen kannst du, wenn du oben auf deinen Namen klickst.

Geht das einmal nicht, installiere das Spiel noch einmal wie oben. Dein Spielstand bleibt.

## Wo alles liegt

Alles liegt in dem Ordner, den du beim Installieren angibst, auch auf einem anderen Laufwerk: Spiel, Karte, Spielstand, Sicherungen und Updates. Außerhalb legt der Installer nur die Verknüpfungen an, unter Windows dazu den Eintrag in der Liste der installierten Apps. Der Ordner muss ohne Administratorrechte beschreibbar sein, `C:\Programme` geht deshalb nicht. Enthält er schon andere Dateien, bekommt das Spiel darin einen eigenen Ordner.

| System | Vorschlag |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Einzelhandel-Live` |
| macOS | `~/Library/Application Support/Einzelhandel-Live` |
| Linux | `~/.local/share/einzelhandel-live` |

Im Ordner `daten` darin liegen Spielstand und tägliche Sicherungen.

**Umziehen:** Schließe das Spiel, starte den Installer noch einmal und gib den neuen Ordner an. Der Spielstand zieht mit um, der alte Ordner wird aufgeräumt.

**Ohne Nachfrage installieren:** Unter Windows `Einzelhandel-Live-Setup.exe /S /D=D:\Spiele\Einzelhandel-Live`, unter macOS und Linux hängst du an den Befehl oben `-s -- --ordner /pfad/zum/ordner` an.

## Entfernen

Beende das Spiel. Unter Windows entfernst du es in den Einstellungen unter „Apps“. Unter macOS und Linux rufst du das auf:

```bash
curl -fsSL https://github.com/elamodding/Einzelhander-Browser-Simulator/releases/latest/download/einzelhandel-live-installieren.sh | bash -s entfernen
```

Der Spielstand bleibt liegen, bis du den Ordner von oben löschst. Windows fragt danach.
