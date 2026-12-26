# GEWAROU

**Deutsch** · [English](README.en.md)

**War ich hier schon mal?** Eine Karte fürs iPhone, die den eigenen Standort und alle früheren Touren zeigt, mit Datum. Die Touren kommen als GPX-Dateien aus einer Tracking-App, getestet ist [Runmeter](https://runmeter.com). Läuft nach der Installation auch ohne Internet, ohne Konto und ohne eigenen Server. Die Oberfläche ist deutsch oder englisch, je nach Sprache des Browsers.

App: **https://thefive.github.io/GEWAROU/**

## Installieren (iPhone)

1. https://thefive.github.io/GEWAROU/ in Safari öffnen.
2. Teilen → **Zum Home-Bildschirm**.
3. App vom Home-Bildschirm starten und den Standort erlauben.

Der Import muss in der App auf dem Home-Bildschirm passieren, nicht im Safari-Tab. Beide haben getrennte Speicher.

## Installieren (Android)

Die Adresse in Chrome öffnen, dann im Menü (⋮) **Zum Startbildschirm hinzufügen** oder **App installieren** wählen. Die technischen Voraussetzungen sind erfüllt, auf einem Android-Gerät getestet ist die App aber noch nicht. Hinweise in der App sprechen vom iPhone.

## Tracks importieren

1. In Runmeter alle Touren als GPX exportieren und das ZIP in der Dateien-App sichern.
2. In der App **Tracks → Tracks importieren** antippen und das ZIP auswählen.

Das Entpacken übernimmt die App. Bei vielen Touren kann das eine Weile dauern, solange die App offen lassen.

**Neue Touren:** genauso, als einzelne GPX-Datei oder wieder als ZIP. Schon vorhandene werden übersprungen.

Welche Dateien und ZIPs gehen und woher die Art einer Tour kommt, steht in [IMPORT.md](IMPORT.md).

## Farben und graue Karte

Unter **Filter** hat jede Art von Tour ein Farbfeld. Ohne eigene Wahl sind alle Touren rot. Die App merkt sich die Farben auf dem Gerät.

Oben links lässt sich die Karte auf **Grau** umstellen, dann heben sich die farbigen Touren besser ab.

## Heatmap

Im Ebenen-Menü oben links lassen sich die **Routen** von **Linien** auf **Heatmap** umschalten. Die Farbe zeigt dann, wie viele Touren an einer Stelle entlangführen: dunkelrot für eine, gelb ab 300. Viel begangene Wege werden außerdem breiter. Die Auswahl nach Art unter **Filter** gilt auch hier, die eigenen Farben nur bei den Linien.

## Offline

App und Tracks sind immer da. Der Kartenhintergrund braucht Internet. Schon angesehene Ausschnitte bleiben eine Zeit lang im Zwischenspeicher (höchstens 3.000 Kacheln), damit sie nicht jedes Mal neu geladen werden.

Karten auf Vorrat laden kann die App bewusst nicht: Die [Regeln der OpenStreetMap-Server](https://operations.osmfoundation.org/policies/tiles/) erlauben das nicht.

## Datenschutz

Tracks und Standort bleiben auf dem Gerät. Die Kartenserver von OpenStreetMap und OpenTopoMap sehen, welche Kartenausschnitte geladen werden. GPX-, ZIP- und `.gewarou`-Dateien sind in `.gitignore` ausgeschlossen.

Wird die App vom iPhone gelöscht, sind auch die Tracks dort weg. Das Archiv also aufheben.

## Entwickeln

    npm test     # Tests
    npm start    # http://localhost:8080

Aufbau und Regeln stehen in [AGENTS.md](AGENTS.md), auch für KI-Assistenten. Es gibt keinen Build-Schritt. Nach jeder Änderung an der App `VERSION` in `sw.js` erhöhen, sonst bekommen installierte Geräte sie nicht.

## Lizenz

Der Code steht unter der [MIT-Lizenz](LICENSE). Kartendaten © OpenStreetMap-Mitwirkende. Leaflet: BSD-2-Clause, siehe `vendor/leaflet/LICENSE`.
