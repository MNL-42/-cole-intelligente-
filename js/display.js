// Affichage adaptatif : l'interface se met à l'échelle de l'écran (téléphone, ordinateur, télévision, mur d'images)
// et propose le plein écran, un mode présentation et une taille réglable.
import { html, ic, sheet, toast } from './ui.js';

const root = document.documentElement;
const ZOOMS = [0.85, 1, 1.25, 1.5, 2, 2.5, 3];
// Seuils en « rem » (1 rem = taille du texte à l'écran) : l'agencement dépend donc de la place réelle, pas du nombre de pixels.
const BP = [['w-tab', 45], ['w-pc', 64], ['w-xl', 100], ['w-xxl', 140]];
let zoom = 1;
try { const z = parseFloat(localStorage.getItem('ei.zoom')); if (ZOOMS.includes(z)) zoom = z; } catch { /* réglage non mémorisé */ }

export function layout() {
  root.style.setProperty('--ui-zoom', zoom);
  const fs = parseFloat(getComputedStyle(root).fontSize) || 16;
  const w = window.innerWidth / fs; const h = window.innerHeight / fs;
  root.classList.toggle('w-xs', w < 22.5);
  for (const [c, min] of BP) root.classList.toggle(c, w >= min);
  root.classList.toggle('h-short', h < 30 && w > h);
}

export const fullscreenOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
export const canFullscreen = () => !!(root.requestFullscreen || root.webkitRequestFullscreen);
export async function toggleFullscreen() {
  try {
    if (!fullscreenOn()) await (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' });
    else await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    return true;
  } catch { toast('Le plein écran n’est pas disponible sur cet appareil.'); return false; }
}
// Mode présentation : plein écran, menus masqués (pour projeter un cours ou un tableau).
export async function togglePresentation() {
  const on = document.body.classList.toggle('projection');
  try {
    if (on && canFullscreen() && !fullscreenOn()) await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    else if (!on && fullscreenOn()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } catch { /* le mode présentation fonctionne aussi sans plein écran */ }
  syncButtons();
  return on;
}

// Économie de données : photos remplacées par des illustrations légères. Automatique si le réseau est lent ou si l'économie est demandée.
export const saverMode = () => { try { return localStorage.getItem('ei.saver') || 'auto'; } catch { return 'auto'; } };
export const saverOn = () => {
  const m = saverMode(); if (m === '1') return true; if (m === '0') return false;
  const c = navigator.connection; return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')));
};
export function setSaver(m) { try { m === 'auto' ? localStorage.removeItem('ei.saver') : localStorage.setItem('ei.saver', m); } catch { /* ignoré */ } document.body.classList.toggle('saver', saverOn()); }

export function setZoom(z) {
  zoom = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], z));
  try { localStorage.setItem('ei.zoom', String(zoom)); } catch { /* ignoré */ }
  layout();
}
const stepZoom = (d) => { const i = Math.max(0, ZOOMS.indexOf(zoom)); setZoom(ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + d))]); };

function syncButtons() {
  const f = fullscreenOn();
  document.querySelectorAll('[data-fs]').forEach((b) => {
    b.innerHTML = String(ic(f ? 'minimize' : 'maximize'));
    b.setAttribute('aria-label', f ? 'Quitter le plein écran' : 'Plein écran');
    b.title = f ? 'Quitter le plein écran (F)' : 'Plein écran (F)';
  });
}

export function displaySheet() {
  const s = sheet(html`<h2>Affichage</h2>
    <p class="muted small">Pour projeter sur un grand écran : plein écran, puis agrandissez le texte si besoin.</p>
    <div class="col">
      ${canFullscreen() ? html`<button class="btn block" id="d-fs" style="justify-content:flex-start;min-height:3.5rem">${ic(fullscreenOn() ? 'minimize' : 'maximize')}<span class="grow" style="text-align:left"><b>${fullscreenOn() ? 'Quitter le plein écran' : 'Plein écran'}</b><br><small class="muted">Raccourci : touche F</small></span></button>` : html`<p class="muted small">Le plein écran n’est pas proposé par ce navigateur. Sur iPhone, ajoutez l’application à l’écran d’accueil.</p>`}
      <button class="btn block" id="d-pr" style="justify-content:flex-start;min-height:3.5rem">${ic('presentation')}<span class="grow" style="text-align:left"><b>${document.body.classList.contains('projection') ? 'Quitter la présentation' : 'Mode présentation'}</b><br><small class="muted">Plein écran sans menus</small></span></button>
      <div class="row card flat" style="justify-content:space-between"><b>Taille de l’affichage</b>
        <span class="row"><button class="btn icon" id="d-m" aria-label="Réduire">A−</button><b id="d-v" style="min-width:3.5rem;text-align:center">${Math.round(zoom * 100)} %</b><button class="btn icon" id="d-p" aria-label="Agrandir">A+</button></span></div>
      <button class="btn ghost" id="d-0">Taille automatique</button>
      <div class="col" style="gap:.5rem"><b>Économie de données</b><div class="tabs" role="radiogroup" aria-label="Économie de données">${[['auto', 'Auto'], ['1', 'Activée'], ['0', 'Désactivée']].map(([k, l]) => html`<button class="tab" role="radio" aria-selected="${saverMode() === k}" data-sv="${k}">${l}</button>`)}</div></div>
    </div><button class="btn ghost block" data-close>Fermer</button>`);
  const v = () => { s.el.querySelector('#d-v').textContent = `${Math.round(zoom * 100)} %`; };
  s.el.addEventListener('click', async (e) => {
    const sv = e.target.closest('[data-sv]');
    if (sv) { setSaver(sv.dataset.sv); s.el.querySelectorAll('[data-sv]').forEach((x) => x.setAttribute('aria-selected', String(x === sv))); toast('Appliqué aux prochaines pages.', 'ok'); return; }
    const id = e.target.closest('button')?.id;
    if (id === 'd-fs') { s.close(); await toggleFullscreen(); }
    else if (id === 'd-pr') { s.close(); await togglePresentation(); }
    else if (id === 'd-m') { stepZoom(-1); v(); }
    else if (id === 'd-p') { stepZoom(1); v(); }
    else if (id === 'd-0') { setZoom(1); v(); }
  });
}

function fab() {
  if (document.getElementById('disp-fab')) return;
  const b = document.createElement('button');
  b.id = 'disp-fab'; b.className = 'disp-fab'; b.type = 'button'; b.setAttribute('aria-label', 'Affichage et plein écran'); b.title = 'Affichage et plein écran';
  b.innerHTML = String(ic('monitor')); b.addEventListener('click', displaySheet);
  document.body.appendChild(b);
}

export function initDisplay() {
  layout(); fab(); syncButtons(); document.body.classList.toggle('saver', saverOn());
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', layout);
  document.addEventListener('fullscreenchange', () => { if (!fullscreenOn()) document.body.classList.remove('projection'); syncButtons(); layout(); });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'f') return;
    const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
    if (canFullscreen()) { e.preventDefault(); toggleFullscreen(); }
  });
}
