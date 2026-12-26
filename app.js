import { parseGpx, zipEntries, unpack, kindOf, nearby, newestFirst } from './gpx.js';
import { createHeat, MAX_TOURS } from './heat.js';
import { loadTracks, saveTracks, clearTracks } from './db.js';

const $ = id => document.getElementById(id);
const COLOR = '#c2185b', SELECTED = '#0b57d0', HEAT_LABEL = '#820019';
const LABEL_ZOOM = 14, MAX_LABELS = 25;

// ---------- Sprache ----------
// Deutsch, wenn der Browser so eingestellt ist, sonst Englisch. Beide Texte stehen immer nebeneinander: tr('deutsch', 'english')
const lang = navigator.language || 'en', DE = /^de\b/i.test(lang);
const tr = (de, en) => (DE ? de : en);
const locale = DE ? 'de-DE' : /^en\b/i.test(lang) ? lang : 'en-GB';
const month = tr('2-digit', 'short'); // englisch ausgeschrieben, sonst sind Tag und Monat verwechselbar
document.documentElement.lang = tr('de', 'en');
document.title = tr('GEWAROU – War ich hier schon mal?', 'GEWAROU – Have I been here before?');
if (!DE) {
  $('answer').children[0].textContent = 'Loading tracks …';
  $('btn-locate').ariaLabel = 'Where am I?';
  $('sheet-close').ariaLabel = 'Close';
}

const fmtDate = new Intl.DateTimeFormat(locale, { day: '2-digit', month, year: 'numeric' });
const fmtDay = new Intl.DateTimeFormat(locale, { weekday: 'short', day: '2-digit', month, year: 'numeric' });
const num = n => n.toLocaleString(locale);
const typeName = type => (type === 'Unbekannt' ? tr('Unbekannt', 'Unknown') : type); // gespeichert wird immer „Unbekannt“
const date = (t, f = fmtDate) => (t.start == null ? tr('ohne Datum', 'no date') : f.format(t.start));
const km = m => `${(m / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
const hours = s => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')} h`;
const tours = n => (n === 1 ? tr('1 Tour', '1 tour') : `${num(n)} ${tr('Touren', 'tours')}`);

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
let posError = '', denied = false;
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
const osmCredit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' + tr('-Mitwirkende', ' contributors');
const osm = className => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  { maxZoom: 19, crossOrigin: true, attribution: osmCredit, className });
const bases = {
  Karte: osm(''),
  Grau: osm('grau'), // gleiche Kacheln, per CSS entfärbt: teilt sich den Offline-Speicher mit „Karte“
  Topo: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    { maxZoom: 19, maxNativeZoom: 17, crossOrigin: true, attribution: `${osmCredit}, SRTM | © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)` }),
};
(bases[store.get('base', 'Karte')] ?? bases.Karte).addTo(map);
const layerMenu = L.control.layers({ [tr('Karte', 'Map')]: bases.Karte, [tr('Grau', 'Grey')]: bases.Grau, Topo: bases.Topo }, null, { position: 'topleft' }).addTo(map);
map.on('baselayerchange', e => store.set('base', Object.keys(bases).find(k => bases[k] === e.layer)));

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
  list.prepend(el('strong', { textContent: tr('Karte', 'Map') }));
  list.append(el('div', { className: 'routes' }, el('strong', { textContent: tr('Routen', 'Routes') }), mode(tr('Linien', 'Lines'), false), mode('Heatmap', true),
    el('div', { className: 'legend' }, el('span', { textContent: tours(1) }), el('i'), el('span', { textContent: tr(`ab ${MAX_TOURS}`, `${MAX_TOURS}+`) }))));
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
  if (hits.length) showTours(hits, tours(hits.length) + tr(' an dieser Stelle', ' at this spot'));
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
  if (!navigator.geolocation) { posError = tr('Dieses Gerät liefert keinen Standort', 'This device provides no location'); return updateAnswer(); }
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
    denied = err.code === 1;
    posError = denied ? tr('Standort ist nicht freigegeben', 'Location access is off') : tr('Kein GPS-Empfang', 'No GPS signal');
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
  if (!tracks.length) return set(tr('Noch keine Tracks', 'No tracks yet'), tr('Hier tippen, um sie zu importieren', 'Tap here to import them'));
  if (posError) return set(posError, denied ? (/iPhone|iPad/.test(navigator.userAgent) ? tr('iPhone: Einstellungen → Datenschutz → Ortungsdienste', 'iPhone: Settings → Privacy → Location Services') : tr('Bitte in den Einstellungen von Browser oder Gerät erlauben', 'Please allow it in your browser or device settings')) : tr('Die Karte kannst du trotzdem benutzen', 'You can still use the map'));
  if (!pos) return set(tr('Standort wird gesucht …', 'Finding your location …'), '');
  performance.mark('here');
  const all = here(), on = all.filter(isOn), other = all.length - on.length;
  performance.measure('here', 'here');
  const more = other ? tr(` · ${other}× mit ausgeblendeter Art`, ` · ${other}× with a hidden type`) : '';
  const acc = pos.acc > 100 ? ` · ${tr('GPS ungenau', 'GPS inaccurate')} (±${Math.round(pos.acc)} m)` : '';
  if (on.length) set(tr(`Hier warst du ${on.length}×`, `You have been here ${on.length}×`), `${tr('zuletzt', 'last:')} ${date(on[0])}${more}${acc}`, true);
  else set(tr('Hier warst du noch nicht', 'You have not been here yet'), `${tr('Umkreis', 'within')} ${Math.round(radius())} m${more}${acc}`);
}

$('answer').onclick = () => {
  if (!ready) return;
  if (!tracks.length) return showMenu();
  if (!pos) return startWatch();
  const all = here();
  if (all.length) showTours(all, tours(all.length) + tr(' hier', ' here'));
};

// ---------- Unteres Blatt ----------
function openSheet(title, ...body) {
  $('sheet-title').textContent = title;
  $('sheet-body').replaceChildren(...body);
  $('sheet-body').scrollTop = 0;
  $('sheet').hidden = false;
}
// Kartenhinweis (© OpenStreetMap) über das Blatt schieben, er muss sichtbar bleiben
new ResizeObserver(() => document.body.style.setProperty('--sheet', `${$('sheet').offsetHeight}px`)).observe($('sheet'));
function select(t) { selected = t; drawHighlight(); drawLabels(); }
function closeSheet() {
  $('sheet').hidden = true;
  if (selected) select(null);
}
$('sheet-close').onclick = closeSheet;

function showTours(list, title) {
  if (selected) select(null);
  const whole = el('button', { className: 'link', type: 'button', textContent: tr('Ganze Tour zeigen', 'Show whole tour'), hidden: true, onclick: () => {
    setFollow(false);
    const [s, w, n, e] = selected.bbox;
    map.fitBounds([[s, w], [n, e]], { paddingTopLeft: [20, 100], paddingBottomRight: [20, $('sheet').offsetHeight + 20] });
  } });
  const rows = list.map(t => {
    const info = [typeName(t.type), km(t.dist), t.dur && hours(t.dur), t.name].filter(Boolean).join(' · ');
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
  const reset = el('button', { className: 'link reset', type: 'button', textContent: tr('Farben zurücksetzen', 'Reset colours'), hidden: !Object.keys(colors).length, onclick: () => {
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
    const picker = el('input', { type: 'color', value: colorOf(type), ariaLabel: `${tr('Farbe für', 'Colour for')} ${typeName(type)}`,
      oninput: () => { colors[type] = picker.value; reset.hidden = false; recolor(); }, onchange: drawLabels });
    pickers.push(picker);
    return el('div', { className: 'type' },
      el('label', {}, box, el('span', { textContent: typeName(type) }), el('small', { textContent: num(n) })), picker);
  });
  openSheet(tr('Welche Touren zeigen?', 'Which tours to show?'), ...(rows.length ? [...rows, reset] : [el('p', { textContent: tr('Noch keine Tracks importiert.', 'No tracks imported yet.') })]));
};

function showMenu(message) {
  closeSheet();
  const parts = [];
  if (message) parts.push(el('p', { textContent: message }));
  if (!tracks.length) parts.push(el('p', { textContent: tr('War ich hier schon mal? Die App zeigt deine früheren Touren auf der Karte und sagt dir, wann du zuletzt hier warst.',
    'Have I been here before? This app shows your past tours on the map and tells you when you were last here.') }));
  parts.push(
    el('p', { textContent: tracks.length ? tr(`${tours(tracks.length)} gespeichert, neueste vom ${date(tracks[0])}.`, `${tours(tracks.length)} stored, latest: ${date(tracks[0])}.`) : tr('Noch keine Tracks gespeichert.', 'No tracks stored yet.') }),
    el('button', { className: 'big', type: 'button', textContent: tr('Tracks importieren', 'Import tracks'), onclick: () => $('file').click() }),
    el('p', { className: 'muted', textContent: tr('GPX-Dateien einzeln oder als ZIP, zum Beispiel der Export aus Runmeter. Bereits vorhandene Touren werden übersprungen. Alles bleibt auf diesem Gerät.',
      'Single GPX files or a ZIP of them, for example the export from Runmeter. Tours you already have are skipped. Everything stays on this device.') }));
  if (tracks.length) parts.push(el('button', { className: 'link danger', type: 'button', textContent: tr('Alle Tracks löschen', 'Delete all tracks'), onclick: async () => {
    if (!confirm(tr(`Wirklich alle ${tours(tracks.length)} von diesem Gerät löschen?`, `Really delete all ${tours(tracks.length)} from this device?`))) return;
    try { await clearTracks(); } catch (e) { return showMenu(`${tr('Löschen fehlgeschlagen', 'Deleting failed')}: ${e?.message}`); }
    tracks = [];
    drawTracks();
    updateAnswer();
    showMenu();
  } }));
  parts.push(el('a', { className: 'link', href: tr('https://github.com/TheFive/GEWAROU#readme', 'https://github.com/TheFive/GEWAROU/blob/main/README.en.md'), target: '_blank', rel: 'noopener', textContent: tr('Anleitung und Quellcode', 'Instructions and source code') }));
  openSheet('Tracks', ...parts);
}
$('btn-menu').onclick = () => showMenu();

// ---------- Import ----------
$('file').onchange = async () => {
  const files = [...$('file').files];
  $('file').value = '';
  if (!files.length || !ready) return;
  closeSheet();
  const bar = el('progress', { max: 1, value: 0 }), info = el('p', { textContent: tr('Lese Dateien …', 'Reading files …') });
  openSheet(tr('Import läuft', 'Importing'), info, bar);
  $('sheet-close').hidden = $('tools').hidden = true;

  const known = new Set(tracks.map(t => t.id)), added = [], bad = [];
  let dup = 0, empty = 0, last = 0;
  const add = t => { if (!t) empty++; else if (known.has(t.id)) dup++; else { known.add(t.id); added.push(t); } };
  const progress = async (i, n) => {
    if (Date.now() - last < 100) return;
    last = Date.now();
    bar.value = i / n;
    info.textContent = tr(`${i} von ${n} Dateien`, `${i} of ${n} files`);
    await new Promise(r => setTimeout(r));
  };
  let msg;
  const first = !tracks.length;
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
    msg = [`${tours(added.length)} ${tr('neu importiert', 'imported')}`, dup && `${dup} ${tr('schon vorhanden', 'already there')}`, empty && `${empty} ${tr('ohne Strecke', 'without a track')}`,
      bad.length && `${bad.length} ${tr('nicht lesbar', 'unreadable')}: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ' …' : ''}`].filter(Boolean).join(', ') + '.';
  } catch (e) {
    msg = `${tr('Speichern fehlgeschlagen, es wurde nichts übernommen', 'Saving failed, nothing was imported')}: ${e?.message ?? e}`;
  }
  $('sheet-close').hidden = $('tools').hidden = false;
  drawTracks();
  updateAnswer();
  showMenu(msg);
  // ohne Standort stünde die Karte irgendwo: neueste Tour zeigen
  if (first && tracks.length && !pos) {
    const [s, w, n, e] = tracks[0].bbox;
    map.fitBounds([[s, w], [n, e]], { maxZoom: 15, paddingTopLeft: [20, 100], paddingBottomRight: [20, $('sheet').offsetHeight + 20] });
  }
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
  $('answer').children[0].textContent = tr('Tracks konnten nicht geladen werden', 'Could not load tracks');
  $('answer').children[1].textContent = e?.message ?? '';
}
performance.mark('bereit');
