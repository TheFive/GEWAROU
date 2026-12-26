#!/usr/bin/env node
// Runmeter-Export (ZIP mit GPX) in eine kleine Importdatei fürs iPhone umwandeln.
// Läuft unter macOS, Windows und Linux mit Node 22 oder neuer, aus jedem Verzeichnis.
import { openAsBlob } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { zipEntries, parseGpx, pack, kindOf } from './gpx.js';

const HILFE = `Aufruf: node konvertieren.mjs <Export.zip> [Ziel]

  <Export.zip>  ZIP mit GPX-Dateien
  [Ziel]        Ordner oder Datei mit Endung .gewarou
                ohne Angabe: Tracks.gewarou neben dem ZIP

Pfade mit Leerzeichen in Anführungszeichen setzen.`;
const ende = text => { console.error(text); process.exit(1); };

const args = process.argv.slice(2);
if (args.includes('-h') || args.includes('--help')) { console.log(HILFE); process.exit(0); }
if (args.length < 1 || args.length > 2) ende(HILFE);
const src = resolve(args[0]);
if (!(await stat(src).catch(() => null))?.isFile()) ende(`Datei nicht gefunden: ${src}`);
const ziel = resolve(args[1] ?? dirname(src));
const out = /\.gewarou$/i.test(ziel) ? ziel : join(ziel, 'Tracks.gewarou');
console.log('Lese', src);

const tracks = new Map(), bad = [];
let n = 0, empty = 0, dup = 0;
const blobSrc = await openAsBlob(src);
if (await kindOf(blobSrc) !== 'zip') ende(`Das ist keine ZIP-Datei: ${src}`);
for await (const f of zipEntries(blobSrc)) {
  n++;
  try {
    const t = parseGpx(await f.text());
    if (!t) empty++; else if (tracks.has(t.id)) dup++; else tracks.set(t.id, t);
  } catch (e) { bad.push(`${f.name}: ${e.message}`); }
  if (n % 100 === 0 || n === f.total) process.stdout.write(`\r${n} / ${f.total}`);
}
const list = [...tracks.values()];
if (!list.length) ende('\nKeine Touren gefunden, es wurde nichts geschrieben.');
const blob = await pack(list);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, new Uint8Array(await blob.arrayBuffer()));

const pts = list.reduce((a, t) => a + t.segs.reduce((x, s) => x + s.length / 2, 0), 0);
console.log(`\n${n} Dateien: ${list.length} Tracks, ${empty} ohne Strecke, ${dup} doppelt, ${bad.length} unlesbar`);
bad.forEach(b => console.log('  ', b));
console.log(`${pts.toLocaleString('de-DE')} Punkte, ${(blob.size / 1e6).toFixed(1)} MB → ${out}`);
