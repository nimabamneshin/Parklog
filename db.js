export const DB_VERSION = 3;
export const STORES = ['vehicles','movements','operators','targets','locations','positions','importBatches','settings','identifications'];
let db;
export function openDB() {
  if (db) return Promise.resolve(db);
  return new Promise((res, rej) => {
    const rq = indexedDB.open('bamneshin', DB_VERSION);
    rq.onupgradeneeded = e => {
      const d = rq.result, tx = rq.transaction, old = e.oldVersion;
      const mk = (name, opts) => d.objectStoreNames.contains(name) ? tx.objectStore(name) : d.createObjectStore(name, opts);
      const ix = (s, n, k, o) => { if (!s.indexNames.contains(n)) s.createIndex(n, k, o); };
      if (old < 1) {
        ix(mk('vehicles', { keyPath: 'id', autoIncrement: true }), 'vin', 'vin', { unique: true });
        const m = mk('movements', { keyPath: 'id' });
        ['vin','timestamp','operatorId','vehicleId','sourceBatchId'].forEach(k => ix(m, k, k));
        mk('operators', { keyPath: 'id' });
        mk('targets', { keyPath: 'vin' });
        mk('locations', { keyPath: 'id', autoIncrement: true });
        mk('positions', { keyPath: 'id', autoIncrement: true });
        mk('importBatches', { keyPath: 'id', autoIncrement: true });
        mk('settings', { keyPath: 'key' });
      }
      if (old < 3) {
        const q = mk('identifications', { keyPath: 'id' });
        ['vin', 'timestamp', 'operatorId'].forEach(k => ix(q, k, k));
      }
      if (old < 2) {
        ix(tx.objectStore('positions'), 'locationId', 'locationId');
        ix(tx.objectStore('targets'), 'listVersion', 'listVersion');
      }
    };
    rq.onsuccess = () => { db = rq.result; res(db); };
    rq.onerror = () => rej(rq.error);
  });
}
const wrap = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function store(name, mode = 'readonly') { return (await openDB()).transaction(name, mode).objectStore(name); }
export const get = async (s, k) => wrap((await store(s)).get(k));
export const getAll = async s => wrap((await store(s)).getAll());
export const put = async (s, v) => wrap((await store(s, 'readwrite')).put(v));
export const add = async (s, v) => wrap((await store(s, 'readwrite')).add(v));
export const del = async (s, k) => wrap((await store(s, 'readwrite')).delete(k));
export const count = async s => wrap((await store(s)).count());
export const byIndex = async (s, idx, key) => wrap((await store(s)).index(idx).getAll(key));
export async function getSetting(key, def = null) { const r = await get('settings', key); return r ? r.value : def; }
export const setSetting = (key, value) => put('settings', { key, value });
