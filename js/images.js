// Photos : adresses vérifiées listées dans assets/images/image-sources.json, avec image de remplacement.
import { html, raw, flag } from './ui.js';
import { saverOn } from './display.js';

let SOURCES = {};
const FALLBACK = 'assets/images/repli.svg';

export async function loadImages() {
  try {
    const r = await fetch('assets/images/image-sources.json', { cache: 'force-cache' });
    if (r.ok) SOURCES = await r.json();
  } catch { /* les illustrations de remplacement seront utilisées */ }
}
export const source = (key) => SOURCES[key] || null;

// Image adaptée à la largeur demandée (version réduite pour les connexions faibles).
export function photo(key, { w = 640, ratio = 16 / 9, cls = '', eager = false } = {}) {
  const s = SOURCES[key];
  if (!s || saverOn()) return html`<img class="${cls}" src="${FALLBACK}" alt="" width="${w}" height="${Math.round(w / ratio)}">`;
  const u = (x) => `${s.base}?auto=compress&cs=tinysrgb&fit=crop&w=${x}&h=${Math.round(x / ratio)}`;
  return html`<img class="${cls}" src="${u(w)}" srcset="${u(Math.round(w / 2))} ${Math.round(w / 2)}w, ${u(w)} ${w}w, ${u(w * 2)} ${w * 2}w"
    sizes="(min-width:1024px) ${w}px, 100vw" alt="${s.alt}" width="${w}" height="${Math.round(w / ratio)}" data-fb="${FALLBACK}"
    loading="${eager ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">`;
}
// Bandeau photo avec le drapeau de la RDC, en haut des pages principales.
export const banner = (key, { cap = '' } = {}) => html`<div class="pbanner">${photo(key, { w: 960, ratio: 21 / 8 })}${cap ? html`<span class="cap">${cap}</span>` : ''}${flag()}</div>`;
export const credit = (key) => { const s = SOURCES[key]; return s ? `Photo : ${s.auteur} / ${s.source}` : ''; };

// Si une photo ne charge pas, on affiche l'illustration locale.
document.addEventListener('error', (e) => {
  const t = e.target;
  if (t?.tagName === 'IMG' && t.dataset.fb) { const f = t.dataset.fb; delete t.dataset.fb; t.removeAttribute('srcset'); t.src = f; }
}, true);
export { raw };
