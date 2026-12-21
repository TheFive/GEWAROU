// Tracks dauerhaft auf dem Gerät speichern (IndexedDB).
const open = new Promise((ok, no) => {
  const r = indexedDB.open('gewarou', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('tracks', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
open.catch(() => {}); // Fehler meldet der jeweilige Aufrufer

async function run(mode, fn) {
  const tx = (await open).transaction('tracks', mode), req = fn(tx.objectStore('tracks'));
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}

export const loadTracks = () => run('readonly', s => s.getAll());
export const saveTracks = list => run('readwrite', s => { for (const t of list) s.put(t); });
export const clearTracks = () => run('readwrite', s => s.clear());
