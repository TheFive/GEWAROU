#!/usr/bin/env node
// Runmeter-Export (ZIP mit GPX) in eine kleine Importdatei fürs iPhone umwandeln.
// Aufruf: node konvertieren.mjs [Daten/Export.zip]
import { openAsBlob } from 'node:fs';
import { readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { zipEntries, parseGpx, pack } from './gpx.js';

const daten = join(import.meta.dirname, 'Daten');
let src = process.argv[2];
if (!src) {
  const zips = (await readdir(daten)).filter(f => /\.zip$/i.test(f)).map(f => join(daten, f));
  const age = await Promise.all(zips.map(async f => [(await stat(f)).mtimeMs, f]));
  src = age.sort((a, b) => b[0] - a[0])[0]?.[1];
  if (!src) { console.error('Kein ZIP in Daten/ gefunden.'); process.exit(1); }
}
console.log('Lese', src);

const tracks = new Map(), bad = [];
let n = 0, empty = 0, dup = 0;
for await (const f of zipEntries(await openAsBlob(src))) {
  n++;
  try {
    const t = parseGpx(await f.text());
    if (!t) empty++; else if (tracks.has(t.id)) dup++; else tracks.set(t.id, t);
  } catch (e) { bad.push(`${f.name}: ${e.message}`); }
  if (n % 100 === 0 || n === f.total) process.stdout.write(`\r${n} / ${f.total}`);
}
const list = [...tracks.values()];
const blob = await pack(list), out = join(daten, 'Tracks.gewarou');
await writeFile(out, new Uint8Array(await blob.arrayBuffer()));

const pts = list.reduce((a, t) => a + t.segs.reduce((x, s) => x + s.length / 2, 0), 0);
console.log(`\n${n} Dateien: ${list.length} Tracks, ${empty} ohne Strecke, ${dup} doppelt, ${bad.length} unlesbar`);
bad.forEach(b => console.log('  ', b));
console.log(`${pts.toLocaleString('de-DE')} Punkte, ${(blob.size / 1e6).toFixed(1)} MB → ${out}`);
