# Import: Formate und Tourarten

**Deutsch** · [English](IMPORT.en.md)

Getestet ist bisher nur der **GPX-Export aus Runmeter** (iPhone, deutsche Oberfläche). GPX-Dateien anderer Apps sollten gehen, wenn sie die Bedingungen unten erfüllen.

## Welche Dateien gehen?

Die App erkennt das Format am Inhalt, nicht an der Endung.

| Datei | Import | Hinweis |
|---|---|---|
| `.gpx` | ja | auch mehrere auf einmal |
| `.zip` mit GPX-Dateien | ja | Unterordner sind erlaubt, andere Dateien im ZIP werden übergangen |
| `.gewarou` | ja | kompakte Datei aus `konvertieren.mjs`, siehe unten |
| `.gpx.gz`, `.fit`, `.tcx`, `.kml` | nein | vorher in GPX umwandeln, im ZIP werden sie ohne Meldung übergangen |

Beim ZIP gehen nur unverschlüsselte Dateien, ungepackt oder mit Deflate (das übliche Verfahren). ZIP64 und ZIPs im ZIP gehen nicht.

## Was muss in der GPX-Datei stehen?

- Aufgezeichnete Strecken als `<trk>` mit `<trkpt lat="…" lon="…">`. Geplante Routen (`<rte>`) und Wegpunkte (`<wpt>`) werden nicht gelesen.
- Elemente ohne Namensraum-Präfix, also `<trkpt>` und nicht `<gpx:trkpt>`.
- Eine vollständige Datei, die mit `</gpx>` endet.

**Eine Datei ergibt eine Tour.** Mehrere `<trk>` in einer Datei werden zusammengefasst, Name und Art kommen vom ersten.

## Was wird übernommen?

| In der App | Aus der GPX-Datei | Wenn es fehlt |
|---|---|---|
| Art | `<type>` im `<trk>`, vor dem ersten Punkt | „Unbekannt“ |
| Name | `<name>` im `<trk>`, vor dem ersten Punkt | leer |
| Datum | `abvio:startTime` (Runmeter), sonst `<time>` des ersten Punkts | „ohne Datum“ |
| Dauer | `abvio:runTime` (Runmeter), sonst erster bis letzter Punkt, Pausen zählen mit | keine Angabe |
| Länge | `abvio:distance` (Runmeter), sonst aus den Punkten berechnet | |

Höhe, Puls und andere Zusatzdaten werden nicht gespeichert. Die Linie wird auf 4 m genau vereinfacht. Bei Sprüngen über 500 m und bei Punkten auf 0/0 wird sie unterbrochen.

## Wie entstehen die Tourarten?

Es gibt **keine Zuordnungstabelle**. Der Text aus `<type>` wird unverändert zur Tourart:

    <trk>
      <name>Feierabendrunde</name>
      <type>Wanderung</type>
      <trkseg>…

- Jeder Text ergibt eine eigene Zeile unter **Filter**. `Lauf`, `Run` und `running` sind also drei verschiedene Arten. Eine Zahl wie `9` bleibt die Zahl.
- Welche Texte vorkommen, bestimmt die exportierende App, bei Runmeter auch deren Sprache und eigene Aktivitäten.

Arten, die zum ersten Mal importiert werden, sind gleich sichtbar. Unter **Filter** lassen sie sich ausblenden, die App merkt sich das.

## Wenn das ZIP auf dem Gerät nicht geht

Normalerweise nicht nötig. Scheitert ein sehr großes Archiv auf einem älteren Gerät, lässt es sich am Computer verkleinern (Node 22 oder neuer, in einer Kopie dieses Repositorys):

    node konvertieren.mjs Pfad/zum/Export.zip

Das geht unter macOS, Windows und Linux. Neben dem ZIP entsteht `Tracks.gewarou`, das sich in der App genauso importieren lässt wie ein ZIP. Ein anderes Ziel lässt sich als zweiter Parameter angeben, `--help` zeigt alle Angaben.

## Doppelte Touren

Schon vorhandene Touren werden übersprungen. Runmeter-Touren erkennt die App an deren Kennung (`abvio:appInstanceID` und `abvio:runID`), alle anderen an Startzeit, erstem Punkt und Länge. Eine schon importierte Tour wird nicht aktualisiert, auch wenn sich Name oder Art geändert haben.

## Eine andere App unterstützen

Das Lesen steckt in `parseGpx` und `zipEntries` in `gpx.js`. Für eine neue Quelle bitte eine künstliche Beispieldatei nach `test/beispiele/` legen (keine echten Orte) und in `test/gpx.test.mjs` prüfen.
