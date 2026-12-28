# Einzelhandel-Live

Browserspiel im Stil von Leitstelle-Live: Baue deine Supermarktkette in Sachsen auf, schicke LKW zu deinen Märkten und halte die Lager voll. Gedacht für `einzelhandel.leitstelle-live.de`.

Das Spiel ist eigenständig. An Leitstelle-Live wird nichts geändert, siehe [docs/EINBINDUNG.md](docs/EINBINDUNG.md).

## Was drin ist

- **1.761 Märkte in Sachsen** aus OpenStreetMap, und nur Sachsen. Jeden davon kannst du bauen und ausbauen.
- **Lager** mit Abteilungen für Trocken-, Kühl- und Tiefkühlware, Warenannahme, Fuhrpark, Werkstatt und Verwaltung.
- **Nachschub**: LKW fahren zu 11 Großlagern und bringen Ware zurück. Die Preise wechseln täglich.
- **Aufträge** deiner Märkte. Fahrzeuge fahren über das echte Straßennetz.
- **Mitarbeiter**, die Erfahrung sammeln, geschult und befördert werden: Verkäufer, Vertretungskraft, Stv. Filialleiter, Filialleiter, Bezirksleiter, Lager- und Logistikmitarbeiter, Warenannahme, Inventurhelfer und Fahrer.
- **Dazu**: Kundenzufriedenheit, Inventur, Fahrzeugverschleiß, automatische Disposition durch den Bezirksleiter, 15 Ränge, Tagesziele, Erfolge, Rangliste, Saisons und Events.
- **Verwaltung** unter `/admin`: Spieler, Märkte, alle Spielwerte, Events, Protokoll, Sicherungen. Siehe [docs/VERWALTUNG.md](docs/VERWALTUNG.md).

## Auf dem eigenen Rechner spielen

Für Windows, macOS und Linux, mit Updates per Klick: [docs/LOKAL.md](docs/LOKAL.md).

## Auf einen Server bringen

Ein Installer, eine Datei. Alles Weitere steht in [INSTALL.md](INSTALL.md).

## Entwickeln

Du brauchst Node.js ab 22.18.

```bash
npm ci && npm --prefix web ci && npm --prefix web run build
```

```bash
npm run dev
```

Das Spiel läuft dann auf http://localhost:8095. Einen Admin legst du so an:

```bash
DATA_DIR=./var ADMIN_PASSWORD='mindestens-10-zeichen' npm run server -- create-admin Chef
```

| Befehl | Zweck |
| --- | --- |
| `npm run typecheck` und `npm test` | Server prüfen |
| `npm --prefix web run build` | Oberfläche prüfen und bauen |
| `./build-release.sh --lokal` | Alle Pakete nach `dist/` bauen |
| `node lokal/pruefen.mjs dist` | Installation und Update auf diesem Rechner durchspielen |

| Ordner | Inhalt |
| --- | --- |
| `server/` | Spielserver in TypeScript, ohne Abhängigkeiten zur Laufzeit, Daten in SQLite |
| `web/` | Oberfläche und Verwaltung mit Vue und Leaflet |
| `data/` | Märkte, Straßennetz, Grenze und Spielwerte |
| `tools/karte/` | Erzeugt die Kartendaten neu |
| `lokal/` | Installer, Start und Updates für den eigenen Rechner |
| `installer/` | Installer, Dienst, nginx-Vorlagen, Serverbefehl |

### Neue Version

Version in `VERSION` erhöhen, Abschnitt in `CHANGELOG.md` schreiben, nach `main` bringen. Nach grüner CI entsteht das GitHub-Release mit dem Installer von selbst.

## Daten und Rechte

- Märkte, Straßen, Grenze und Kartenbilder: © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), Lizenz ODbL, bezogen über OpenFreeMap. Straße und Ort der Märkte sind aus der Nachbarschaft abgeleitet und keine amtlichen Adressen.
- Die Kartenbilder kommen von `tile.openstreetmap.org` und werden auf dem Server zwischengespeichert. Für viele Spieler ist ein eigener Kachelserver nötig, siehe die [Nutzungsregeln](https://operations.osmfoundation.org/policies/tiles/).
- Schriften Barlow und Saira Condensed: SIL Open Font License.
- Namen von Handelsketten gehören ihren Inhabern. Das Spiel zeigt sie, wie sie in OpenStreetMap stehen, und verwendet keine Logos. Es besteht keine Verbindung zu den Unternehmen.
