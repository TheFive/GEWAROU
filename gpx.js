// GPX/ZIP lesen, Tracks vereinfachen, Abstände berechnen.
// Kommt ohne DOM aus und läuft deshalb im Browser und in Node.
//
// Track: { id, start (ms|null), name, type, dist (m), dur (s|null), bbox [s,w,n,e], segs: [Float64Array lat,lon,…] }

const M_LAT = 111195; // Meter je Breitengrad
const mLon = lat => M_LAT * Math.cos(lat * Math.PI / 180);

export const TOLERANCE_M = 4;
const MAX_GAP_M = 500; // größere Sprünge sind GPS-Aussetzer: nicht verbinden

function meters(la1, lo1, la2, lo2) {
  return Math.hypot((la2 - la1) * M_LAT, (lo2 - lo1) * mLon((la1 + la2) / 2));
}

/** Quadrat des Abstands Punkt–Strecke in der Ebene. */
function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
}

/** Douglas-Peucker, iterativ (Tracks haben bis zu 25.000 Punkte). */
export function simplify(pts, tol = TOLERANCE_M) {
  const n = pts.length / 2;
  if (n < 3) return Float64Array.from(pts);
  const k = mLon(pts[0]), x = new Float64Array(n), y = new Float64Array(n);
  for (let i = 0; i < n; i++) { y[i] = pts[2 * i] * M_LAT; x[i] = pts[2 * i + 1] * k; }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const b = stack.pop(), a = stack.pop();
    let max = tol * tol, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segDist2(x[i], y[i], x[a], y[a], x[b], y[b]);
      if (d > max) { max = d; idx = i; }
    }
    if (idx > 0) { keep[idx] = 1; stack.push(a, idx, idx, b); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1]);
  return Float64Array.from(out);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function text(xml, tag) {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))`).exec(xml);
  if (!m) return '';
  if (m[1] !== undefined) return m[1].trim();
  return m[2].replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, h, d, n) =>
    h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] ?? all).trim();
}

export function bboxOf(segs) {
  const b = [90, 180, -90, -180];
  for (const s of segs) for (let i = 0; i < s.length; i += 2) {
    if (s[i] < b[0]) b[0] = s[i];
    if (s[i] > b[2]) b[2] = s[i];
    if (s[i + 1] < b[1]) b[1] = s[i + 1];
    if (s[i + 1] > b[3]) b[3] = s[i + 1];
  }
  return b;
}

/** Liest eine GPX-Datei. null = gültig, aber ohne Strecke. Wirft bei Nicht-GPX. */
export function parseGpx(xml) {
  if (!/<gpx[\s>]/.test(xml) || !/<\/gpx>\s*$/.test(xml)) throw new Error('Keine vollständige GPX-Datei');

  const segs = [];
  let dist = 0, cur = [];
  const flush = () => { if (cur.length >= 4) segs.push(simplify(cur)); cur = []; };
  const re = /<trkpt\s([^>]*)>|<\/trkseg>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[1] === undefined) { flush(); continue; }
    const lat = parseFloat(/\blat\s*=\s*["']([^"']+)/.exec(m[1])?.[1]);
    const lon = parseFloat(/\blon\s*=\s*["']([^"']+)/.exec(m[1])?.[1]);
    // Runmeter schreibt 0/0, wenn kein GPS da war
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (lat === 0 && lon === 0)) { flush(); continue; }
    if (cur.length) {
      const d = meters(cur[cur.length - 2], cur[cur.length - 1], lat, lon);
      if (d > MAX_GAP_M) flush(); else dist += d;
    }
    cur.push(lat, lon);
  }
  flush();
  if (!segs.length) return null;

  const trkAt = xml.indexOf('<trk>') >= 0 ? xml.indexOf('<trk>') : xml.indexOf('<trk ');
  const firstPt = xml.indexOf('<trkpt');
  const head = xml.slice(trkAt, firstPt);
  const times = [text(xml.slice(firstPt), 'time'), text(xml.slice(xml.lastIndexOf('<trkpt')), 'time')].map(Date.parse);
  const abvio = text(xml, 'abvio:startTime'); // "2013-04-13 10:00:00.000", UTC
  const start = [abvio ? Date.parse(abvio.replace(' ', 'T') + 'Z') : NaN, times[0]].find(Number.isFinite) ?? null;
  const dur = parseFloat(text(xml, 'abvio:runTime')) || (times[1] - times[0]) / 1000 || null;
  const inst = text(xml, 'abvio:appInstanceID'), run = text(xml, 'abvio:runID');
  return {
    id: inst && run ? `${inst}-${run}` : `${start}|${segs[0][0]}|${segs[0][1]}|${Math.round(dist)}`,
    start,
    name: text(head, 'name'),
    type: text(head, 'type') || 'Unbekannt',
    dist: Math.round(parseFloat(text(xml, 'abvio:distance')) || dist),
    dur: dur && Math.round(dur),
    bbox: bboxOf(segs),
    segs,
  };
}

/** Alle Tracks, die höchstens `radius` Meter an der Stelle vorbeiführen. */
export function nearby(tracks, lat, lon, radius) {
  const kx = mLon(lat), dLat = radius / M_LAT, dLon = radius / kx, r2 = radius * radius, out = [];
  for (const t of tracks) {
    const b = t.bbox;
    if (lat < b[0] - dLat || lat > b[2] + dLat || lon < b[1] - dLon || lon > b[3] + dLon) continue;
    if (t.segs.some(s => {
      for (let i = 2; i < s.length; i += 2) {
        if (segDist2(0, 0, (s[i - 1] - lon) * kx, (s[i - 2] - lat) * M_LAT,
          (s[i + 1] - lon) * kx, (s[i] - lat) * M_LAT) <= r2) return true;
      }
      return false;
    })) out.push(t);
  }
  return out;
}

export const newestFirst = (a, b) => (b.start ?? -Infinity) - (a.start ?? -Infinity) || 0;

// ---------- ZIP ----------

const stream = (blob, tr) => new Response(blob.stream().pipeThrough(tr));

/** Liefert die GPX-Dateien eines ZIP nacheinander; es liegt immer nur eine im Speicher. */
export async function* zipEntries(blob) {
  const view = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer());
  const tailAt = Math.max(0, blob.size - 65557), tail = await view(tailAt, blob.size);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP-Datei ist beschädigt');
  const size = tail.getUint32(e + 12, true), off = tail.getUint32(e + 16, true);
  if (off === 0xffffffff) throw new Error('ZIP64 wird nicht unterstützt');
  const dir = await view(off, off + size), list = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const nl = dir.getUint16(p + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nl));
    if (/\.gpx$/i.test(name) && !name.startsWith('__MACOSX')) {
      list.push({ name, method: dir.getUint16(p + 10, true), csize: dir.getUint32(p + 20, true), at: dir.getUint32(p + 42, true) });
    }
    p += 46 + nl + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  for (const f of list) {
    yield {
      name: f.name, total: list.length,
      text: async () => {
        const h = await view(f.at, f.at + 30);
        const a = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
        const raw = blob.slice(a, a + f.csize);
        if (f.method === 0) return raw.text();
        if (f.method !== 8) throw new Error('Unbekannte ZIP-Kompression');
        return stream(raw, new DecompressionStream('deflate-raw')).text();
      },
    };
  }
}

// ---------- Kompakte Importdatei (.gewarou) ----------
// gzip( "GEWA" | uint32 Länge | JSON-Kopf | Int32 lat,lon … in 1e-6 Grad ), little endian

export async function pack(tracks) {
  const head = tracks.map(({ segs, bbox, ...t }) => ({ ...t, segs: segs.map(s => s.length) }));
  const json = new TextEncoder().encode(JSON.stringify(head));
  const n = tracks.reduce((a, t) => a + t.segs.reduce((x, s) => x + s.length, 0), 0);
  const buf = new DataView(new ArrayBuffer(8 + json.length + 4 * n));
  new Uint8Array(buf.buffer).set(new TextEncoder().encode('GEWA'));
  buf.setUint32(4, json.length, true);
  new Uint8Array(buf.buffer).set(json, 8);
  let p = 8 + json.length;
  for (const t of tracks) for (const s of t.segs) for (const v of s) { buf.setInt32(p, Math.round(v * 1e6), true); p += 4; }
  return stream(new Blob([buf.buffer]), new CompressionStream('gzip')).blob();
}

export async function unpack(blob) {
  const buf = new DataView(await stream(blob, new DecompressionStream('gzip')).arrayBuffer());
  if (new TextDecoder().decode(new Uint8Array(buf.buffer, 0, 4)) !== 'GEWA') throw new Error('Keine GEWAROU-Importdatei');
  const len = buf.getUint32(4, true);
  let p = 8 + len;
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf.buffer, 8, len))).map(t => {
    const segs = t.segs.map(n => {
      const s = new Float64Array(n);
      for (let i = 0; i < n; i++, p += 4) s[i] = buf.getInt32(p, true) / 1e6;
      return s;
    });
    return { ...t, segs, bbox: bboxOf(segs) };
  });
}

/** Erkennt das Format am Inhalt, nicht an der Endung. */
export async function kindOf(blob) {
  const b = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
  if (b[0] === 0x50 && b[1] === 0x4b) return 'zip';
  if (b[0] === 0x1f && b[1] === 0x8b) return 'gewarou';
  return 'gpx';
}
