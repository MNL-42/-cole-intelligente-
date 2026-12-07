// Stockage local (IndexedDB) : lecture hors connexion, documents téléchargés, brouillons et file d'envoi.
// Tout est propre à l'utilisateur connecté et effacé à la déconnexion.
import { isNetworkError } from './errors.js';

const DB_NAME = 'ei-local'; const VERSION = 1;
const STORES = ['cache', 'docs', 'drafts', 'outbox'];
let dbp = null; let owner = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('indexeddb_absent'));
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  dbp.catch(() => { dbp = null; });
  return dbp;
}
async function tx(store, mode, fn) {
  try {
    const d = await open();
    return await new Promise((resolve, reject) => {
      const t = d.transaction(store, mode); const s = t.objectStore(store);
      const out = fn(s); t.oncomplete = () => resolve(out?.result ?? out); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
    });
  } catch { return undefined; }
}
const k = (key) => `${owner || 'anon'}|${key}`;
export function setOwner(id) { owner = id; }
export const get = (store, key) => tx(store, 'readonly', (s) => s.get(k(key)));
export const put = (store, key, val) => tx(store, 'readwrite', (s) => s.put(val, k(key)));
export const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(k(key)));
export async function all(store) {
  const d = await open().catch(() => null); if (!d) return [];
  return new Promise((resolve) => {
    const out = []; const prefix = `${owner || 'anon'}|`;
    const c = d.transaction(store, 'readonly').objectStore(store).openCursor();
    c.onsuccess = () => { const cur = c.result; if (!cur) return resolve(out); if (String(cur.key).startsWith(prefix)) out.push({ key: String(cur.key).slice(prefix.length), value: cur.value }); cur.continue(); };
    c.onerror = () => resolve(out);
  });
}
export async function wipeAll() {
  for (const s of STORES) await tx(s, 'readwrite', (st) => st.clear());
}

// ---------- Lecture avec secours hors connexion ----------
const listeners = new Set();
let usingCache = false;
export const onCacheState = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
function flag(v) { if (usingCache !== v) { usingCache = v; listeners.forEach((fn) => fn(v)); } }
export const isOnline = () => navigator.onLine !== false;

// Exécute la requête ; en cas de coupure réseau, renvoie la dernière copie enregistrée.
export async function cached(key, run) {
  try {
    const { data, error } = await run();
    if (error) throw error;
    flag(false);
    put('cache', key, { at: Date.now(), data });
    return data;
  } catch (e) {
    if (isNetworkError(e)) {
      const c = await get('cache', key);
      if (c) { flag(true); return c.data; }
    }
    throw e;
  }
}
export const forget = (prefix) => all('cache').then((rows) => Promise.all(rows.filter((r) => r.key.startsWith(prefix)).map((r) => del('cache', r.key))));

// ---------- Brouillons ----------
export const saveDraft = (key, val) => put('drafts', key, { at: Date.now(), val });
export const loadDraft = async (key) => (await get('drafts', key))?.val;
export const dropDraft = (key) => del('drafts', key);

// ---------- File d'envoi : une action n'est « envoyée » que lorsque le serveur l'a confirmée ----------
const handlers = new Map();
const outListeners = new Set();
let syncing = false;
export const registerOutbox = (type, fn) => handlers.set(type, fn);
export const onOutbox = (fn) => { outListeners.add(fn); return () => outListeners.delete(fn); };
const ping = () => outListeners.forEach((fn) => fn());
export async function queue(type, id, payload, meta = {}) {
  await put('outbox', id, { id, type, payload, meta, at: Date.now(), tries: 0, state: 'pending' });
  ping(); sync();
}
export const pending = async (filter = () => true) => (await all('outbox')).map((r) => r.value).filter(filter).sort((a, b) => a.at - b.at);
export async function discard(id) { await del('outbox', id); ping(); }
export async function sync() {
  if (syncing || !isOnline()) return;
  syncing = true;
  try {
    const items = await pending();
    for (const it of items) {
      const h = handlers.get(it.type); if (!h) continue;
      try {
        await h(it);
        await del('outbox', it.id);
      } catch (e) {
        if (isNetworkError(e)) break;
        await put('outbox', it.id, { ...it, tries: it.tries + 1, state: 'failed', error: String(e?.message || e) });
      }
      ping();
    }
  } finally { syncing = false; ping(); }
}
export async function retryFailed() {
  for (const it of await pending((x) => x.state === 'failed')) await put('outbox', it.id, { ...it, state: 'pending', tries: 0 });
  sync();
}
window.addEventListener('online', () => { flag(false); sync(); });
setInterval(() => { if (isOnline()) sync(); }, 20000);
