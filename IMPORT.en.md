# Import: formats and tour types

[Deutsch](IMPORT.md) · **English**

So far only the **GPX export from Runmeter** (iPhone, German interface) has been tested. GPX files from other apps should work if they meet the conditions below.

## Which files work?

The app recognises the format by content, not by file extension.

| File | Import | Note |
|---|---|---|
| `.gpx` | yes | several at once are fine |
| `.zip` containing GPX files | yes | subfolders are allowed, other files in the ZIP are ignored |
| `.gewarou` | yes | compact file made by `konvertieren.mjs`, see below |
| `.gpx.gz`, `.fit`, `.tcx`, `.kml` | no | convert to GPX first; inside a ZIP they are ignored without a message |

ZIP files must be unencrypted, and either uncompressed or compressed with Deflate (the usual method). ZIP64 and ZIPs inside ZIPs do not work.

## What must the GPX file contain?

- Recorded tracks as `<trk>` with `<trkpt lat="…" lon="…">`. Planned routes (`<rte>`) and waypoints (`<wpt>`) are not read.
- Elements without a namespace prefix: `<trkpt>`, not `<gpx:trkpt>`.
- A complete file ending with `</gpx>`.

**One file becomes one tour.** Several `<trk>` in one file are combined; name and type come from the first.

## What is imported?

| In the app | From the GPX file | If missing |
|---|---|---|
| Type | `<type>` in `<trk>`, before the first point | "Unbekannt" (unknown) |
| Name | `<name>` in `<trk>`, before the first point | empty |
| Date | `abvio:startTime` (Runmeter), otherwise `<time>` of the first point | "ohne Datum" (no date) |
| Duration | `abvio:runTime` (Runmeter), otherwise first to last point, including breaks | not shown |
| Distance | `abvio:distance` (Runmeter), otherwise calculated from the points | |

Elevation, heart rate and other extra data are not stored. The line is simplified to within 4 m. It is interrupted at jumps of more than 500 m and at points located at 0/0.

## Where do tour types come from?

There is **no mapping table**. The text in `<type>` becomes the tour type unchanged:

    <trk>
      <name>Evening walk</name>
      <type>Wanderung</type>
      <trkseg>…

- Each distinct text gets its own row under **Filter**. `Lauf`, `Run` and `running` are therefore three different types. A number such as `9` stays that number.
- Which texts appear depends on the exporting app. For Runmeter, it also depends on the app's language and your own activities.

Types imported for the first time are visible right away. You can hide them under **Filter**; the app remembers this.

## If the ZIP does not work on the device

You normally will not need this. If a very large archive fails on an older device, you can shrink it on a computer (Node 22 or later, in a copy of this repository):

    node konvertieren.mjs path/to/export.zip

This works on macOS, Windows and Linux. `Tracks.gewarou` is created next to the ZIP and can be imported in the app just like a ZIP. You can give a different destination as a second parameter; `--help` lists the options (in German).

## Duplicate tours

Tours you already have are skipped. The app recognises Runmeter tours by their identifiers (`abvio:appInstanceID` and `abvio:runID`), and all others by start time, first point and distance. A tour that has already been imported is not updated, even if its name or type has changed.

## Supporting another app

Reading is done by `parseGpx` and `zipEntries` in `gpx.js`. For a new source, please add an artificial sample file to `test/beispiele/` (no real places) and test it in `test/gpx.test.mjs`.
