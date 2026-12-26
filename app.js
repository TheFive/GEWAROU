import { parseGpx, zipEntries, unpack, kindOf, nearby, newestFirst } from './gpx.js';
import { createHeat, MAX_TOURS } from './heat.js';
import { loadTracks, saveTracks, clearTracks } from './db.js';

const $ = id => document.getElementById(id);
const COLOR = '#c2185b', SELECTED = '#0b57d0', HEAT_LABEL = '#820019';
const LABEL_ZOOM = 14, MAX_LABELS = 25;

const fmtDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtDay = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const date = (t, f = fmtDate) => (t.start == null ? 'ohne Datum' : f.format(t.start));
const km = m => `${(m / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`;
const hours = s => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')} h`;
const tours = n => (n === 1 ? '1 Tour' : `${n.toLocaleString('de-DE')} Touren`);

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* nur Komfort */ } },
};

// ---------- Zustand ----------
let tracks = [];           // alle, neueste zuerst
let selected = null;
let pos = null;            // { lat, lon, acc }
let posError = '';
let follow = true;
let ready = false;
const enabled = { Wanderung: true, Walk: true, Unbekannt: true, ...store.get('types', {}) };
const isOn = t => enabled[t.type] === true;
const colors = store.get('colors', {}); // nur selbst gewählte Farben, sonst gilt COLOR
const colorOf = type => colors[type] ?? COLOR;
let heatOn = store.get('mode', 'linien') === 'heatmap';

// ---------- Karte ----------
const view = store.get('view', { c: [51.2, 10.4], z: 6 });
const map = L.map('map', { zoomControl: false, preferCanvas: true }).setView(view.c, view.z);
map.attributionControl.setPrefix(false);
const osmCredit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende';
const osm = className => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  { maxZoom: 19, crossOrigin: true, attribution: osmCredit, className });
const bases = {
  Karte: osm(''),
  Grau: osm('grau'), // gleiche Kacheln, per CSS entfärbt: teilt sich den Offline-Speicher mit „Karte“
  Topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, maxNativeZoom: 17, crossOrigin: true, attribution: `${osmCredit}, SRTM | © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)` }),
};
(bases[store.get('base', 'Karte')] ?? bases.Karte).addTo(map);
const layerMenu = L.control.layers(bases, null, { position: 'topleft' }).addTo(map);
map.on('baselayerchange', e => store.set('base', e.name));

const canvas = L.canvas({ padding: 0.2 });
const lines = L.layerGroup().addTo(map);
const heat = createHeat(map);
const labels = L.layerGroup().addTo(map);
let highlight = null;
const latLngs = t => t.segs.map(s => {
  const a = [];
  for (let i = 0; i < s.length; i += 2) a.push([s[i], s[i + 1]]);
  return a;
});

function drawTracks() {
  lines.clearLayers();
  if (heatOn) heat.show(tracks.filter(isOn)); else heat.hide();
  for (const t of heatOn ? [] : tracks) {
    if (!isOn(t)) continue;
    t.line ??= L.polyline(latLngs(t), { renderer: canvas, interactive: false, color: colorOf(t.type), weight: 3, opacity: 0.6, smoothFactor: 1.5 });
    lines.addLayer(t.line);
  }
  drawHighlight();
  drawLabels();
}

// Zweite Gruppe im Ebenen-Menü: Leaflet kennt nur eine Auswahl „eins von mehreren“
{
  const mode = (label, on) => el('label', {}, el('input', { type: 'radio', name: 'routen', className: 'leaflet-control-layers-selector', checked: heatOn === on, onchange: () => {
    heatOn = on;
    store.set('mode', on ? 'heatmap' : 'linien');
    document.body.classList.toggle('heat', on);
    drawTracks();
  } }), ` ${label}`);
  document.body.classList.toggle('heat', heatOn);
  const list = layerMenu.getContainer().querySelector('.leaflet-control-layers-list');
  list.prepend(el('strong', { textContent: 'Karte' }));
  list.append(el('div', { className: 'routes' }, el('strong', { textContent: 'Routen' }), mode('Linien', false), mode('Heatmap', true),
    el('div', { className: 'legend' }, el('span', { textContent: '1 Tour' }), el('i'), el('span', { textContent: `ab ${MAX_TOURS}` }))));
}

function drawHighlight() {
  highlight?.remove();
  if (!selected) { highlight = null; return; }
  // weißer Rand, damit die Auswahl auch neben blau eingefärbten Touren auffällt
  const line = (color, weight) => L.polyline(latLngs(selected), { renderer: canvas, interactive: false, color, weight, opacity: 1 });
  highlight = L.layerGroup([line('#fff', 11), line(SELECTED, 6)]).addTo(map);
}

/** Datum an die Linie: auf den sichtbaren Punkt, der der Bildmitte am nächsten ist. */
function drawLabels() {
  labels.clearLayers();
  if (map.getZoom() < LABEL_ZOOM) return;
  const size = map.getSize(), mid = size.divideBy(2), b = map.getBounds();
  const used = pos ? [map.latLngToContainerPoint([pos.lat, pos.lon])] : []; // Standortpunkt frei halten
  const [s, w, n, e] = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
  const list = selected ? [selected, ...tracks.filter(t => t !== selected)] : tracks;
  for (const t of list) {
    if (labels.getLayers().length >= MAX_LABELS) break;
    if ((t !== selected && !isOn(t)) || t.bbox[0] > n || t.bbox[2] < s || t.bbox[1] > e || t.bbox[3] < w) continue;
    // Kandidaten nach Abstand zur Mitte; der erste ohne Überlappung gewinnt
    const cand = [];
    for (const g of t.segs) for (let i = 0; i < g.length; i += 2) {
      if (g[i] < s || g[i] > n || g[i + 1] < w || g[i + 1] > e) continue;
      const p = map.latLngToContainerPoint([g[i], g[i + 1]]);
      if (p.x < 45 || p.x > size.x - 45 || p.y < 130 || p.y > size.y - 90) continue;
      cand.push([p, g[i], g[i + 1], (p.x - mid.x) ** 2 + (p.y - mid.y) ** 2]);
    }
    cand.sort((x, y) => x[3] - y[3]);
    const hit = cand.find(([p]) => used.every(u => Math.abs(u.x - p.x) > 92 || Math.abs(u.y - p.y) > 26));
    if (!hit) continue;
    used.push(hit[0]);
    labels.addLayer(L.marker([hit[1], hit[2]], { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'date-label', html: el('b', { textContent: date(t), style: `border-color: ${heatOn ? HEAT_LABEL : colorOf(t.type)}` }) }) }));
  }
}

map.on('moveend', () => {
  const c = map.getCenter();
  store.set('view', { c: [c.lat, c.lng], z: map.getZoom() });
  drawLabels();
});

map.on('click', e => {
  if (!ready) return;
  // Trefferfläche: 22 Pixel um den Finger
  const m = 22 * 40075016 * Math.cos(e.latlng.lat * Math.PI / 180) / (256 * 2 ** map.getZoom());
  const hits = nearby(tracks.filter(isOn), e.latlng.lat, e.latlng.lng, m);
  if (hits.length) showTours(hits, tours(hits.length) + ' an dieser Stelle');
  else closeSheet();
});

// ---------- Standort ----------
const dot = L.circleMarker([0, 0], { interactive: false, renderer: L.svg(), radius: 9, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 });
const ring = L.circle([0, 0], { interactive: false, renderer: dot.options.renderer, radius: 1, color: '#1a73e8', weight: 1, fillOpacity: 0.12 });
let watch = null, lastAnswer = 0, answerTimer = null;

function setFollow(on) {
  follow = on;
  $('btn-locate').classList.toggle('on', on);
}
map.on('dragstart', () => setFollow(false));

function startWatch() {
  if (!navigator.geolocation) { posError = 'Dieses Gerät liefert keinen Standort'; return updateAnswer(); }
  if (watch != null) navigator.geolocation.clearWatch(watch);
  watch = navigator.geolocation.watchPosition(({ coords: c }) => {
    const first = !pos;
    pos = { lat: c.latitude, lon: c.longitude, acc: c.accuracy };
    posError = '';
    ring.setLatLng([pos.lat, pos.lon]).setRadius(pos.acc).addTo(map);
    dot.setLatLng([pos.lat, pos.lon]).addTo(map);
    if (follow) map.setView([pos.lat, pos.lon], first ? Math.max(map.getZoom(), 15) : map.getZoom());
    // höchstens einmal pro Sekunde suchen
    clearTimeout(answerTimer);
    answerTimer = setTimeout(() => { updateAnswer(); drawLabels(); }, Math.max(0, lastAnswer + 1000 - Date.now()));
  }, err => {
    posError = err.code === 1 ? 'Standort ist nicht freigegeben' : 'Kein GPS-Empfang';
    updateAnswer();
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}

$('btn-locate').onclick = () => {
  setFollow(true);
  if (pos) map.setView([pos.lat, pos.lon], Math.max(map.getZoom(), 15));
  startWatch();
};
// iOS hält die Ortung im Hintergrund an
document.addEventListener('visibilitychange', () => { if (!document.hidden) startWatch(); });

const radius = () => Math.min(100, Math.max(30, pos.acc));
const here = () => nearby(tracks, pos.lat, pos.lon, radius());

function updateAnswer() {
  lastAnswer = Date.now();
  if (!ready) return;
  const set = (title, sub, yes = false) => {
    const [a, b] = $('answer').children;
    if (a.textContent !== title) a.textContent = title;
    if (b.textContent !== sub) b.textContent = sub;
    $('answer').classList.toggle('yes', yes);
  };
  if (!tracks.length) return set('Noch keine Tracks', 'Hier tippen, um sie zu importieren');
  if (posError) return set(posError, posError.includes('freigegeben') ? 'iPhone: Einstellungen → Datenschutz → Ortungsdienste' : 'Die Karte kannst du trotzdem benutzen');
  if (!pos) return set('Standort wird gesucht …', '');
  performance.mark('here');
  const all = here(), on = all.filter(isOn), other = all.length - on.length;
  performance.measure('here', 'here');
  const more = other ? ` · ${other}× mit ausgeblendeter Art` : '';
  const acc = pos.acc > 100 ? ` · GPS ungenau (±${Math.round(pos.acc)} m)` : '';
  if (on.length) set(`Hier warst du ${on.length}×`, `zuletzt ${date(on[0])}${more}${acc}`, true);
  else set('Hier warst du noch nicht', `Umkreis ${Math.round(radius())} m${more}${acc}`);
}

$('answer').onclick = () => {
  if (!ready) return;
  if (!tracks.length) return showMenu();
  if (!pos) return startWatch();
  const all = here();
  if (all.length) showTours(all, tours(all.length) + ' hier');
};

// ---------- Unteres Blatt ----------
function openSheet(title, ...body) {
  $('sheet-title').textContent = title;
  $('sheet-body').replaceChildren(...body);
  $('sheet-body').scrollTop = 0;
  $('sheet').hidden = false;
}
function select(t) { selected = t; drawHighlight(); drawLabels(); }
function closeSheet() {
  $('sheet').hidden = true;
  if (selected) select(null);
}
$('sheet-close').onclick = closeSheet;

function showTours(list, title) {
  if (selected) select(null);
  const whole = el('button', { className: 'link', type: 'button', textContent: 'Ganze Tour zeigen', hidden: true, onclick: () => {
    setFollow(false);
    const [s, w, n, e] = selected.bbox;
    map.fitBounds([[s, w], [n, e]], { paddingTopLeft: [20, 100], paddingBottomRight: [20, $('sheet').offsetHeight + 20] });
  } });
  const rows = list.map(t => {
    const info = [t.type, km(t.dist), t.dur && hours(t.dur), t.name].filter(Boolean).join(' · ');
    const row = el('button', { className: 'tour', type: 'button', onclick: () => {
      $('sheet-body').querySelector('.sel')?.classList.remove('sel');
      row.classList.add('sel');
      row.after(whole);
      whole.hidden = false;
      select(t);
    } }, el('strong', { textContent: date(t, fmtDay) }), el('span', { textContent: info }));
    return row;
  });
  openSheet(title, ...rows, whole);
}

function recolor() {
  store.set('colors', colors);
  for (const t of tracks) t.line?.setStyle({ color: colorOf(t.type) });
}

$('btn-filter').onclick = () => {
  closeSheet();
  const pickers = [];
  const reset = el('button', { className: 'link reset', type: 'button', textContent: 'Farben zurücksetzen', hidden: !Object.keys(colors).length, onclick: () => {
    for (const type of Object.keys(colors)) delete colors[type];
    for (const p of pickers) p.value = COLOR;
    reset.hidden = true;
    recolor();
    drawLabels();
  } });
  const count = new Map();
  for (const t of tracks) count.set(t.type, (count.get(t.type) ?? 0) + 1);
  const rows = [...count].sort((a, b) => b[1] - a[1]).map(([type, n]) => {
    const box = el('input', { type: 'checkbox', checked: enabled[type] === true, onchange: () => {
      enabled[type] = box.checked;
      store.set('types', enabled);
      drawTracks();
      updateAnswer();
    } });
    const picker = el('input', { type: 'color', value: colorOf(type), ariaLabel: `Farbe für ${type}`,
      oninput: () => { colors[type] = picker.value; reset.hidden = false; recolor(); }, onchange: drawLabels });
    pickers.push(picker);
    return el('div', { className: 'type' },
      el('label', {}, box, el('span', { textContent: type }), el('small', { textContent: n.toLocaleString('de-DE') })), picker);
  });
  openSheet('Welche Touren zeigen?', ...(rows.length ? [...rows, reset] : [el('p', { textContent: 'Noch keine Tracks importiert.' })]));
};

function showMenu(message) {
  closeSheet();
  const parts = [];
  if (message) parts.push(el('p', { textContent: message }));
  parts.push(
    el('p', { textContent: tracks.length ? `${tours(tracks.length)} gespeichert, neueste vom ${date(tracks[0])}.` : 'Noch keine Tracks gespeichert.' }),
    el('button', { className: 'big', type: 'button', textContent: 'Tracks importieren', onclick: () => $('file').click() }),
    el('p', { className: 'muted', textContent: 'Das ZIP mit allen Touren aus Runmeter oder einzelne GPX-Dateien. Bereits vorhandene Touren werden übersprungen. Alles bleibt auf diesem Gerät.' }));
  if (tracks.length) parts.push(el('button', { className: 'link danger', type: 'button', textContent: 'Alle Tracks löschen', onclick: async () => {
    if (!confirm(`Wirklich alle ${tours(tracks.length)} von diesem Gerät löschen?`)) return;
    try { await clearTracks(); } catch (e) { return showMenu(`Löschen fehlgeschlagen: ${e?.message}`); }
    tracks = [];
    drawTracks();
    updateAnswer();
    showMenu();
  } }));
  openSheet('Tracks', ...parts);
}
$('btn-menu').onclick = () => showMenu();

// ---------- Import ----------
$('file').onchange = async () => {
  const files = [...$('file').files];
  $('file').value = '';
  if (!files.length || !ready) return;
  closeSheet();
  const bar = el('progress', { max: 1, value: 0 }), info = el('p', { textContent: 'Lese Dateien …' });
  openSheet('Import läuft', info, bar);
  $('sheet-close').hidden = $('tools').hidden = true;

  const known = new Set(tracks.map(t => t.id)), added = [], bad = [];
  let dup = 0, empty = 0, last = 0;
  const add = t => { if (!t) empty++; else if (known.has(t.id)) dup++; else { known.add(t.id); added.push(t); } };
  const progress = async (i, n) => {
    if (Date.now() - last < 100) return;
    last = Date.now();
    bar.value = i / n;
    info.textContent = `${i} von ${n} Dateien`;
    await new Promise(r => setTimeout(r));
  };
  let msg;
  try {
    for (const [i, f] of files.entries()) {
      try {
        const kind = await kindOf(f);
        if (kind === 'gewarou') (await unpack(f)).forEach(add);
        else if (kind === 'gpx') add(parseGpx(await f.text()));
        else {
          let k = 0;
          for await (const g of zipEntries(f)) {
            try { add(parseGpx(await g.text())); } catch { bad.push(g.name.split('/').pop()); }
            await progress(++k, g.total);
          }
        }
      } catch { bad.push(f.name); }
      await progress(i + 1, files.length);
    }
    await saveTracks(added);
    navigator.storage?.persist?.().catch(() => {});
    // neue Arten gleich zeigen, bewusst oder bisher ausgeblendete bleiben aus
    const old = new Set(tracks.map(t => t.type));
    for (const t of added) if (!old.has(t.type)) enabled[t.type] ??= true;
    store.set('types', enabled);
    tracks = [...tracks, ...added].sort(newestFirst);
    msg = [`${tours(added.length)} neu importiert`, dup && `${dup} schon vorhanden`, empty && `${empty} ohne Strecke`,
      bad.length && `${bad.length} nicht lesbar: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ' …' : ''}`].filter(Boolean).join(', ') + '.';
  } catch (e) {
    msg = `Speichern fehlgeschlagen, es wurde nichts übernommen: ${e?.message ?? e}`;
  }
  $('sheet-close').hidden = $('tools').hidden = false;
  drawTracks();
  updateAnswer();
  showMenu(msg);
};

// ---------- Start ----------
setFollow(true);
startWatch();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('Offline-Modus nicht verfügbar', e));
try {
  tracks = (await loadTracks()).sort(newestFirst);
  ready = true;
  drawTracks();
  updateAnswer();
  if (!tracks.length) showMenu();
} catch (e) {
  $('answer').children[0].textContent = 'Tracks konnten nicht geladen werden';
  $('answer').children[1].textContent = e?.message ?? '';
}
performance.mark('bereit');
