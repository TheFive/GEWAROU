# Hinweise für KI-Assistenten und Mitentwickler

GEWAROU ist eine offline nutzbare Web-App (PWA) fürs iPhone: „War ich hier schon mal?“ Bedienung siehe `README.md`, Importformate siehe `IMPORT.md`.

## Befehle

    npm test                 # Tests (node --test), Node 22 oder neuer
    npm start                # http://localhost:8080, braucht python3
    node konvertieren.mjs <Export.zip> [Ziel]    # Archiv verkleinern, siehe --help

## Aufbau

| Datei | Aufgabe |
|---|---|
| `app.js` | Oberfläche und Zustand: Karte, Ebenen-Menü, Filter, Import, Standort |
| `gpx.js` | GPX und ZIP lesen, vereinfachen, Abstände, `.gewarou`-Format. Ohne DOM, läuft auch in Node |
| `heat.js` | Heatmap: zählt Touren je Bildpunkt auf einem Canvas |
| `db.js` | IndexedDB |
| `sw.js` | Service Worker: App-Dateien und Kartenkacheln offline |
| `konvertieren.mjs` | Ausweichweg: Archiv am Computer verkleinern. Normalfall ist das ZIP direkt in der App |

Ein Track: `{ id, start, name, type, dist, dur, bbox: [s, w, n, e], segs: [Float64Array lat, lon, …] }`. Einstellungen liegen in `localStorage`.

## Regeln

- **Echte Tracks nie veröffentlichen.** Sie liegen außerhalb des Repositorys, beim Autor in `../gewarou-data/`, und bleiben dort. Keine Orte, Touren oder Bildschirmfotos daraus in Commits, Tests, Doku oder an fremde Dienste. Testdaten sind künstlich.
- **Bei jeder Änderung an der App `VERSION` in `sw.js` erhöhen**, neue Dateien in `FILES` eintragen. Sonst bekommen installierte Geräte sie nicht, oder sie fehlen offline.
- **Ein Push auf `main` geht sofort online** (GitHub Pages).
- Kein Build-Schritt, keine Laufzeit-Abhängigkeiten über das mitgelieferte Leaflet 1.9.4 (`vendor/`) hinaus.
- Neue fremde Server müssen in die Content-Security-Policy in `index.html`. Die App soll ohne auskommen.
- **Kachel-Regeln von OpenStreetMap einhalten** (https://operations.osmfoundation.org/policies/tiles/): kein Vorausladen, keine Offline-Karten, der Hinweis „© OpenStreetMap“ bleibt immer sichtbar.
- Oberfläche deutsch und englisch: jeder sichtbare Text in `app.js` als `tr('deutsch', 'english')`. Kommentare und Commits auf Deutsch.
- Ändert sich der Import, `IMPORT.md` mitziehen. `README` und `IMPORT` gibt es auch auf Englisch (`*.en.md`), immer beide Fassungen ändern.

## Stolperstellen

- Zielgerät ist Safari auf dem iPhone, installiert vom Home-Bildschirm. Chrome am Mac ersetzt den Test dort nicht.
- Ein Archiv kann weit über tausend Touren haben, viele davon auf denselben Wegen. Immer mit allen Arten testen.
- `heat.js`: `willReadFrequently: false` muss ausdrücklich dastehen, sonst zeichnet Chrome etwa 6× langsamer. Ein Farbkanal fasst nur 63 Touren, deshalb wird zwischendurch aufaddiert.
- Die Karte „Grau“ sind die normalen Kacheln mit CSS-Filter, damit sie sich den Offline-Speicher teilen.
