import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { parseGpx, simplify, nearby, zipEntries, pack, unpack, kindOf } from '../gpx.js';

const load = f => readFileSync(new URL(`beispiele/${f}`, import.meta.url), 'utf8');
const wandern = load('wanderung.gpx');

function zip(files) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data, method = 8] of files) {
    const n = Buffer.from(name), raw = Buffer.from(data), c = method ? deflateRawSync(raw) : raw;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(method, 8);
    l.writeUInt32LE(c.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50); d.writeUInt16LE(method, 10);
    d.writeUInt32LE(c.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(l, n, c); dir.push(d, n); at += 30 + n.length + c.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return new Blob([...parts, cd, e]);
}

test('Runmeter-GPX: Kopfdaten, Pause und 0/0-Punkte', () => {
  const t = parseGpx(wandern);
  assert.equal(t.id, 'testgeraet-7');
  assert.equal(t.type, 'Wanderung');
  assert.equal(t.name, 'Runde <Nord> & Süd');
  assert.equal(new Date(t.start).toISOString(), '2024-05-12T08:00:00.000Z');
  assert.equal(t.dist, 1234);
  assert.equal(t.dur, 1800);
  assert.equal(t.segs.length, 3); // Pause + 0/0 trennen
  assert.ok(t.bbox[0] > 49.9);
});

test('fremde GPX ohne Zeit und Art', () => {
  const t = parseGpx(load('ohne-zeit.gpx'));
  assert.equal(t.start, null);
  assert.equal(t.dur, null);
  assert.equal(t.type, 'Unbekannt');
  assert.equal(t.name, 'A & B');
  assert.ok(t.dist > 100);
});

test('ohne Strecke → null, defekt → Fehler', () => {
  assert.equal(parseGpx('<gpx><trk><type>Lauf</type></trk></gpx>'), null);
  assert.throws(() => parseGpx('hallo'));
  assert.throws(() => parseGpx(wandern.slice(0, 1500)));
});

test('große Lücken werden nicht verbunden', () => {
  const p = (a, b) => `<trkpt lat="${a}" lon="${b}"/>`;
  const t = parseGpx(`<gpx><trk><trkseg>${p(50, 7)}${p(50.001, 7)}${p(50.1, 7)}${p(50.101, 7)}</trkseg></trk></gpx>`);
  assert.equal(t.segs.length, 2);
  assert.deepEqual(nearby([t], 50.05, 7, 50), []);
});

test('Vereinfachung hält die Toleranz ein', () => {
  const pts = [];
  for (let i = 0; i < 5000; i++) pts.push(50 + i * 1e-5, 7 + Math.sin(i / 100) * 1e-3);
  const s = simplify(pts);
  assert.ok(s.length < pts.length / 10);
  const tr = [{ segs: [s], bbox: [50, 6.99, 50.05, 7.01] }];
  for (let i = 0; i < pts.length; i += 14) assert.equal(nearby(tr, pts[i], pts[i + 1], 4.2).length, 1);
});

test('Abstand auch zwischen weit entfernten Punkten', () => {
  const t = { segs: [Float64Array.of(50, 7, 50, 7.02)], bbox: [50, 7, 50, 7.02] };
  assert.equal(nearby([t], 50.00035, 7.01, 45).length, 1); // ca. 39 m
  assert.equal(nearby([t], 50.00035, 7.01, 30).length, 0);
});

test('ZIP: gepackt, ungepackt, fremde Dateien', async () => {
  const b = zip([['a/1.gpx', wandern], ['2.GPX', wandern, 0], ['lies.txt', 'x'], ['__MACOSX/1.gpx', 'x']]);
  assert.equal(await kindOf(b), 'zip');
  const got = [];
  for await (const f of zipEntries(b)) got.push(await f.text());
  assert.deepEqual(got, [wandern, wandern]);
  await assert.rejects(async () => { for await (const _ of zipEntries(b.slice(0, 200)));  });
});

test('Importdatei hin und zurück', async () => {
  const a = [parseGpx(wandern), parseGpx(load('ohne-zeit.gpx'))], b = await pack(a);
  assert.equal(await kindOf(b), 'gewarou');
  const c = await unpack(b);
  assert.equal(c.length, 2);
  a.forEach((t, i) => {
    assert.equal(c[i].id, t.id); assert.equal(c[i].start, t.start);
    t.segs.forEach((s, j) => s.forEach((v, k) => assert.ok(Math.abs(v - c[i].segs[j][k]) < 1e-6)));
  });
});
