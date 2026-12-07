// Photos de profil des autres personnes : les photos sont privées (stockage protégé par école).
// Chaque pastille d'initiales portant data-av="chemin" est remplacée par la photo, via une adresse signée temporaire.
import { db } from './supabase.js';

const BUCKET = 'school-files'; const TTL = 6 * 3600;
const urls = new Map(); // chemin -> { url, exp }
let timer = null; let pending = false;

const fresh = (p) => { const u = urls.get(p); return u && u.exp > Date.now() + 60000 ? u.url : null; };
function paint(el, url) {
  if (!url || el.dataset.avDone === url) return;
  const img = new Image(); img.alt = ''; img.decoding = 'async';
  img.onload = () => { el.textContent = ''; el.appendChild(img); el.dataset.avDone = url; };
  img.src = url;
}
async function run() {
  timer = null; if (pending) return; pending = true;
  try {
    const els = [...document.querySelectorAll('[data-av]')].filter((e) => e.dataset.avDone === undefined || !fresh(e.dataset.av));
    const need = [...new Set(els.map((e) => e.dataset.av).filter((p) => p && !fresh(p)))];
    for (let i = 0; i < need.length; i += 80) {
      const part = need.slice(i, i + 80);
      const { data, error } = await db.storage.from(BUCKET).createSignedUrls(part, TTL);
      if (error || !data) continue;
      data.forEach((r) => { if (r.signedUrl && !r.error) urls.set(r.path, { url: r.signedUrl, exp: Date.now() + TTL * 1000 }); });
    }
    els.forEach((e) => paint(e, fresh(e.dataset.av)));
  } catch { /* hors connexion : les initiales restent affichées */ } finally { pending = false; }
}
const schedule = () => { if (!timer) timer = setTimeout(run, 60); };
export function initAvatars() {
  new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.dataset?.av || n.querySelector?.('[data-av]'))))) schedule(); })
    .observe(document.body, { childList: true, subtree: true });
  schedule();
}
export const forgetAvatars = () => urls.clear();
