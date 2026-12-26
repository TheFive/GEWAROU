# GEWAROU

[Deutsch](README.md) · **English**

**Have I been here before?** (German: *War ich hier schon mal?*) A map for iPhone that shows your current position and all your past tours, with dates. Tours come from a tracking app as GPX files; [Runmeter](https://runmeter.com) is the one tested. Once installed, it works without internet, without an account and without a server of your own.

App: **https://thefive.github.io/GEWAROU/**

The interface is in German if your browser is set to German, otherwise in English.

## Install (iPhone)

1. Open https://thefive.github.io/GEWAROU/ in Safari.
2. Share → **Add to Home Screen**.
3. Start the app from the Home Screen and allow location access.

Import your tracks in the app on the Home Screen, not in the Safari tab. The two have separate storage.

## Install (Android)

Open the address in Chrome, then choose **Add to Home screen** or **Install app** from the menu (⋮). The technical requirements are met, but the app has not been tested on an Android device yet. Hints inside the app refer to the iPhone.

## Import tracks

1. In Runmeter, export all tours as GPX and save the ZIP in the Files app.
2. In the app, tap **Tracks → Import tracks** and select the ZIP.

The app unpacks it for you. With many tours this can take a while; keep the app open until it is done.

**New tours:** the same way, as a single GPX file or as a ZIP again. Tours you already have are skipped.

[IMPORT.en.md](IMPORT.en.md) explains which files and ZIPs work and where a tour's type comes from.

## Colours and grey map

Each tour type has a colour field under **Filter**. Until you choose colours, all tours are red. The app remembers them on the device.

The layer menu at the top left can switch the map to **Grey**, which makes the coloured tours stand out.

## Heatmap

In the same menu, **Routes** switches from **Lines** to **Heatmap**. The colour then shows how many tours pass a spot: dark red for one, yellow from 300. Paths you use often also get wider. The type selection under **Filter** applies here too; your own colours apply to lines only.

## Offline

The app and your tracks are always available. The map background needs internet. Areas you have already viewed stay in a cache for a while (up to 3,000 tiles), so they are not downloaded again every time.

The app deliberately cannot download maps in advance: the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) does not allow it.

## Privacy

Tracks and location stay on the device. The map servers of OpenStreetMap and OpenTopoMap see which parts of the map are loaded. GPX, ZIP and `.gewarou` files are excluded in `.gitignore`.

Deleting the app from the phone also deletes the tracks in it, so keep your archive.

## Development

    npm test     # tests
    npm start    # http://localhost:8080

Structure and rules are described in [AGENTS.md](AGENTS.md) (in German), also for AI assistants. There is no build step. Increase `VERSION` in `sw.js` after every change to the app, otherwise installed devices will not receive it.

## License

The code is available under the [MIT License](LICENSE). Map data © OpenStreetMap contributors. Leaflet: BSD-2-Clause, see `vendor/leaflet/LICENSE`.
