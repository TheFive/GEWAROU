// Heatmap: zählt je Bildpunkt, wie viele Touren dort entlangführen, und färbt nach Anzahl.
// Leaflet (global L) wird erst in createHeat gebraucht, heatColors läuft auch in Node.

export const MAX_TOURS = 300; // ab hier hellste Farbe
const CORE = 3, HALO = 1, UNIT = CORE + HALO; // Werte je Tour: Wegmitte zählt UNIT, der Saum nur HALO
const PER_CHANNEL = Math.floor(255 / UNIT);   // mehr Touren passen nicht in einen Farbkanal
const PAD = 0.2, CORE_PX = 3, CORE_M = 12, HALO_WIDTH = 3;
const STOPS = [[130, 0, 25], [205, 25, 20], [245, 125, 15], [255, 238, 90]];

/** RGBA je Zählwert (UNIT = eine Tour), logarithmisch von 1 bis MAX_TOURS Touren. */
export function heatColors() {
  const out = new Uint8ClampedArray((MAX_TOURS * UNIT + 1) * 4);
  for (let v = 1; v <= MAX_TOURS * UNIT; v++) {
    const t = Math.log(Math.max(1, v / UNIT)) / Math.log(MAX_TOURS);
    const x = t * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(x)), f = x - i;
    for (let k = 0; k < 3; k++) out[4 * v + k] = STOPS[i][k] + f * (STOPS[i + 1][k] - STOPS[i][k]);
    // unter einer Tour ausblenden: der Saum erscheint erst, wenn mehrere Touren zusammenkommen
    out[4 * v + 3] = v < UNIT ? 200 * (v - 1) / (UNIT - 1) : 200 + 55 * t;
  }
  return out;
}

/** Mercator-Koordinaten, Welt = 0…1 */
const project = segs => segs.map(s => {
  const o = new Float64Array(s.length);
  for (let i = 0; i < s.length; i += 2) {
    o[i] = s[i + 1] / 360 + 0.5;
    o[i + 1] = 0.5 - Math.atanh(Math.sin(s[i] * Math.PI / 180)) / (2 * Math.PI);
  }
  return o;
});

export function createHeat(map) {
  const colors = new Uint32Array(heatColors().buffer), last = colors.length - 1;
  const pane = map.createPane('heat');
  pane.style.zIndex = 350; // über den Kacheln, unter Auswahl und Standort
  pane.style.pointerEvents = 'none';
  const canvas = document.createElement('canvas'), out = canvas.getContext('2d');
  // ausdrücklich false: ohne Angabe wechselt Chrome nach einigen getImageData auf die CPU, das Zeichnen dauert dann 6× so lang
  const counter = document.createElement('canvas'), ctx = counter.getContext('2d', { willReadFrequently: false });
  const cache = new WeakMap();
  let tracks = null, overlay = null, drawn = null; // drawn: { zoom, bounds }

  function draw() {
    const zoom = map.getZoom(), size = map.getSize();
    if (!size.x || !size.y) return;
    const px = map.getPixelBounds(), pad = size.multiplyBy(PAD).round();
    const min = px.min.subtract(pad), max = px.max.add(pad);
    const bounds = L.latLngBounds(map.unproject(min, zoom), map.unproject(max, zoom));
    const dpr = Math.min(1.5, window.devicePixelRatio || 1); // mehr kostet Zeit und ist kaum zu sehen
    const w = Math.round((max.x - min.x) * dpr), h = Math.round((max.y - min.y) * dpr);
    canvas.width = counter.width = w;
    canvas.height = counter.height = h;

    const world = 256 * 2 ** zoom * dpr, ox = min.x * dpr, oy = min.y * dpr;
    const meter = world / (40075016 * Math.cos(map.getCenter().lat * Math.PI / 180));
    const core = Math.max(CORE_PX * dpr, CORE_M * meter), edge = core * HALO_WIDTH;
    const [s, wst, n, e] = [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()];
    const sum = new Uint16Array(w * h);
    ctx.lineCap = ctx.lineJoin = 'round';
    const clear = () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
    };
    const flush = () => {
      const d = ctx.getImageData(0, 0, w, h).data;
      for (let i = 0, j = 0; i < sum.length; i++, j += 4) sum[i] += d[j] + d[j + 1] + d[j + 2];
    };

    clear();
    let k = 0;
    for (const t of tracks) {
      const b = t.bbox;
      if (b[0] > n || b[2] < s || b[1] > e || b[3] < wst) continue;
      if (k === 3 * PER_CHANNEL) { flush(); clear(); k = 0; }
      let segs = cache.get(t);
      if (!segs) cache.set(t, segs = project(t.segs));
      // ein Pfad je Tour: stroke() zählt Hin- und Rückweg auf derselben Stelle nur einmal
      ctx.beginPath();
      for (const g of segs) {
        let x = g[0] * world - ox, y = g[1] * world - oy, pen = false;
        for (let i = 2; i < g.length; i += 2) {
          const nx = g[i] * world - ox, ny = g[i + 1] * world - oy;
          if (i < g.length - 2 && Math.abs(nx - x) < 1 && Math.abs(ny - y) < 1) continue;
          // Strecken ganz außerhalb des Bildes weglassen
          if ((x < -edge && nx < -edge) || (x > w + edge && nx > w + edge) || (y < -edge && ny < -edge) || (y > h + edge && ny > h + edge)) pen = false;
          else {
            if (!pen) ctx.moveTo(x, y);
            ctx.lineTo(nx, ny);
            pen = true;
          }
          x = nx;
          y = ny;
        }
      }
      const color = v => `rgb(${[0, 1, 2].map(c => (c === k % 3 ? v : 0))})`;
      ctx.strokeStyle = color(HALO);
      ctx.lineWidth = core * HALO_WIDTH;
      ctx.stroke();
      ctx.strokeStyle = color(CORE);
      ctx.lineWidth = core;
      ctx.stroke();
      k++;
    }
    flush();

    const img = out.createImageData(w, h), pix = new Uint32Array(img.data.buffer);
    for (let i = 0; i < pix.length; i++) if (sum[i]) pix[i] = colors[Math.min(sum[i], last)];
    out.putImageData(img, 0, 0);

    // svgOverlay nimmt jedes Element und bewegt es beim Zoomen mit
    if (overlay) overlay.setBounds(bounds);
    else overlay = L.svgOverlay(canvas, bounds, { pane: 'heat' });
    overlay.addTo(map);
    drawn = { zoom, bounds };
  }

  map.on('moveend', () => {
    // beim Mitführen des Standorts nicht jede Sekunde neu rechnen
    if (tracks && !(drawn?.zoom === map.getZoom() && drawn.bounds.contains(map.getBounds()))) draw();
  });
  map.on('resize', () => { if (tracks) draw(); });

  return {
    show(list) { tracks = list; draw(); },
    hide() { tracks = drawn = null; overlay?.remove(); },
  };
}
