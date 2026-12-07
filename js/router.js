// Routeur par ancre (#/chemin) : compatible avec l'hébergement statique de GitHub Pages.
const routes = [];
let current = null; let cleanup = null; let token = 0; let guard = () => null; let renderer = null; let notFound = null;

export function route(pattern, handler, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:[^/]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '/?$');
  routes.push({ pattern, re, keys, handler, opts });
}
export const setGuard = (fn) => { guard = fn; };
export const setRenderer = (fn) => { renderer = fn; };
export const setNotFound = (fn) => { notFound = fn; };
export const path = () => {
  const h = location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h.split('?')[0] : '/';
};
export const query = () => new URLSearchParams((location.hash.split('?')[1]) || '');
export const href = (p) => `#${p}`;
export function go(p, { replace = false } = {}) {
  if (replace) { history.replaceState(null, '', `#${p}`); render(); } else if (location.hash === `#${p}`) render(); else location.hash = p;
}
let navs = 0;
export const back = (fallback = '/accueil') => { if (navs > 1) history.back(); else go(fallback); };
export const refresh = () => render();

function match(p) {
  for (const r of routes) {
    const m = p.match(r.re);
    if (m) return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

async function render() {
  const p = path(); const my = ++token; navs += 1;
  const hit = match(p);
  const redirect = guard(p, hit?.r.opts || {});
  if (redirect && redirect !== p) { location.replace(`#${redirect}`); return; }
  if (cleanup) { try { cleanup(); } catch { /* ignoré */ } cleanup = null; }
  const target = hit || { r: { handler: notFound, opts: {} }, params: {} };
  current = { path: p, pattern: hit?.r.pattern || '*', params: target.params, query: query() };
  let host = renderer ? renderer(target.r.opts, current) : document.getElementById('app');
  if (!host) return;
  // Conteneur neuf à chaque page : les écouteurs de la page précédente disparaissent avec l'ancien.
  const fresh = host.cloneNode(false); host.replaceWith(fresh); host = fresh;
  host.scrollTop = 0; window.scrollTo(0, 0);
  const ctx = { ...current, el: host, alive: () => my === token, onLeave: (fn) => { const prev = cleanup; cleanup = () => { prev?.(); fn(); }; } };
  try {
    await target.r.handler(ctx);
  } catch (e) {
    console.error('page', p, e);
    if (my === token && ctx.fail) ctx.fail(e);
    else if (my === token) { const { friendly } = await import('./errors.js'); const { html, ic } = await import('./ui.js'); host.innerHTML = String(html`<div class="page narrow"><div class="empty"><span class="icobox c-ro">${ic('circle-alert')}</span><h3>Impossible d’afficher cette page</h3><p>${friendly(e)}</p><button class="btn primary" onclick="location.reload()">Réessayer</button></div></div>`); }
  }
  if (my === token) { const h = host.querySelector('h1, h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }
}
export const where = () => current;
export function start() {
  window.addEventListener('hashchange', render);
  render();
}
