# GEWAROU

**War ich hier schon mal?** Eine Karte fürs iPhone, die den eigenen Standort und alle früheren Touren aus Runmeter zeigt, mit Datum. Läuft nach der Installation auch ohne Internet.

## Installieren (iPhone)

1. Die Web-Adresse der App in Safari öffnen.
2. Teilen → **Zum Home-Bildschirm**.
3. App vom Home-Bildschirm starten und den Standort erlauben.

Der Import muss in der App auf dem Home-Bildschirm passieren, nicht im Safari-Tab. Beide haben getrennte Speicher.

## Tracks importieren

**Ganzes Archiv:** in Runmeter alles als GPX exportieren, das ZIP nach `Daten/` legen und auf dem Mac ausführen (Node 22 oder neuer):

    node konvertieren.mjs

Das ergibt `Daten/Tracks.gewarou` mit wenigen MB. Per AirDrop oder iCloud Drive in die Dateien-App des iPhones bringen, dann in der App **Tracks → Tracks importieren**.

**Neue Touren:** einzelne GPX-Dateien direkt am iPhone importieren. Schon vorhandene werden übersprungen.

## Farben und graue Karte

Unter **Filter** hat jede Art von Tour ein Farbfeld. Ohne eigene Wahl sind alle Touren rot. Die App merkt sich die Farben auf dem Gerät.

Oben links lässt sich die Karte auf **Grau** umstellen, dann heben sich die farbigen Touren besser ab.

## Heatmap

Unter **Filter** lässt sich von **Linien** auf **Heatmap** umschalten. Die Farbe zeigt dann, wie viele Touren an einer Stelle entlangführen: dunkelrot für eine, gelb ab 300. Viel begangene Wege werden außerdem breiter. Die Auswahl nach Art gilt auch hier, die eigenen Farben nur bei den Linien.

## Offline

App und Tracks sind immer da. Der Kartenhintergrund ist da, wo man ihn schon angesehen hat (höchstens 3.000 Kacheln). Vor einer Tour also das Gebiet einmal zu Hause ansehen.

## Datenschutz

Tracks und Standort bleiben auf dem Gerät. Die Kartenserver von OpenStreetMap und OpenTopoMap sehen, welche Kartenausschnitte geladen werden. `Daten/`, GPX-, ZIP- und `.gewarou`-Dateien sind in `.gitignore` ausgeschlossen.

Wird die App vom iPhone gelöscht, sind auch die Tracks dort weg. Das Archiv also aufheben.

## Entwickeln

    npm test     # Tests
    npm start    # http://localhost:8080

Es gibt keinen Build-Schritt. Nach jeder Änderung an der App `VERSION` in `sw.js` erhöhen, sonst bekommen installierte Geräte sie nicht.

Kartendaten © OpenStreetMap-Mitwirkende. Leaflet: BSD-2-Clause, siehe `vendor/leaflet/LICENSE`.
