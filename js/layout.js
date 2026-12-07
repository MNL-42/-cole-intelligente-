// Coque de l'application : barre du haut, menu latéral (tablette, ordinateur) et barre du bas (téléphone).
import { S, role, school, active, switchSchool, switchMode } from './auth.js';
import { navFor, roleLabel } from './permissions.js';
import { html, ic, esc, mount, $, sheet, avatar, flag } from './ui.js';
import { N, onNotif } from './notifications.js';
import * as local from './offline.js';
import { go, path, back } from './router.js';
import { canFullscreen, toggleFullscreen, displaySheet, fullscreenOn } from './display.js';

let builtFor = null; let offNotif = null; let offOut = null; let offCache = null;
const app = () => document.getElementById('app');

const activeKey = (p) => {
  const s = '/' + (p.split('/')[1] || '');
  const map = { '/lecon': '/cours', '/lire': '/bibliotheque', '/suivi': '/accueil', '/notifications': '/accueil' };
  return map[s] || s;
};
const badgeFor = (url) => (url === '/sos' ? (N.byKind.sos || 0) : url === '/messages' ? (N.byKind.message || 0) : url === '/devoirs' ? (N.byKind.devoir || 0) + (N.byKind.copie || 0) + (N.byKind.note || 0) : url === '/super' ? (N.byKind.ecole || 0) : url === '/gestion' ? (N.byKind.adhesion || 0) + (N.byKind.parent || 0) : 0);

function link([url, label, icon], cur) {
  const b = badgeFor(url);
  return html`<a class="navlink ${url === '/sos' ? 'sos' : ''}" href="#${url}" ${cur === url ? raw('aria-current="page"') : ''} data-url="${url}">${ic(icon)}<span class="t">${label}</span>${b ? html`<span class="navbadge" aria-label="${b} nouveau">${b > 9 ? '9+' : b}</span>` : ''}</a>`;
}
import { raw } from './ui.js';

export function build() {
  const r = role(); const nav = navFor(r); const cur = activeKey(path());
  const sc = school(); const name = r === 'super' ? 'Plateforme' : sc?.name || '';
  const multi = active().length > 1 || (S.isSuper && S.current);
  mount(app(), html`
    <div class="shell">
      <nav class="sidebar" aria-label="Navigation principale">
        <div class="side-brand"><img src="assets/icons/logo.svg" alt="" width="38" height="38"><div>École Intelligente<small class="ellipsis" style="max-width:10.625rem">${flag()} ${name}</small></div></div>
        ${nav.bar.map((l) => link(l, cur))}
        ${nav.more.length ? html`<div class="side-title">Plus</div>${nav.more.map((l) => link(l, cur))}` : ''}
        ${multi ? html`<div class="side-title">Compte</div><button class="navlink" id="switch" style="background:none;border:0;width:100%">${ic('refresh-cw')}<span class="t">Changer d’espace</span></button>` : ''}
      </nav>
      <div class="main">
        <header class="topbar" id="topbar"></header>
        <div id="view" tabindex="-1"></div>
        <footer class="foot">${flag()}<span>Une école plus proche de vous, partout en RDC</span>${flag()}</footer>
      </div>
      <nav class="bottomnav" aria-label="Navigation principale">${nav.bar.map((l) => link(l, cur))}</nav>
    </div>`);
  builtFor = `${r}|${S.current?.id || ''}|${S.user?.id}`;
  app().hidden = false;
  app().querySelector('#switch')?.addEventListener('click', chooseSpace);
  offNotif?.(); offNotif = onNotif(() => { if (builtFor) refreshBadges(); });
  offOut?.(); offOut = local.onOutbox(drawStatus);
  offCache?.(); offCache = local.onCacheState(drawStatus);
  window.addEventListener('online', drawStatus); window.addEventListener('offline', drawStatus);
}
export function destroy() { builtFor = null; offNotif?.(); offOut?.(); offCache?.(); offNotif = offOut = offCache = null; }
export const key = () => `${role()}|${S.current?.id || ''}|${S.user?.id}`;
export const isBuilt = () => builtFor === key() && !!document.getElementById('view');

function refreshBadges() {
  const nav = navFor(role()); const cur = activeKey(path());
  const all = [...nav.bar, ...nav.more];
  document.querySelectorAll('.navlink[data-url]').forEach((a) => {
    const url = a.dataset.url; const spec = all.find((l) => l[0] === url); if (!spec) return;
    const b = badgeFor(url); a.querySelector('.navbadge')?.remove();
    if (b) a.insertAdjacentHTML('beforeend', `<span class="navbadge" aria-label="${b} nouveau">${b > 9 ? '9+' : b}</span>`);
  });
  const bell = $('#bell .navbadge'); if (bell) { bell.textContent = N.unread > 9 ? '9+' : N.unread; bell.hidden = !N.unread; }
}
export function markActive() {
  const cur = activeKey(path());
  document.querySelectorAll('.navlink[data-url]').forEach((a) => { if (a.dataset.url === cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}

async function drawStatus() {
  const el = $('#netpill'); if (!el) return;
  const offline = navigator.onLine === false;
  const n = (await local.pending()).length;
  if (!offline && !n) { el.hidden = true; return; }
  el.hidden = false; el.className = `badge ${offline ? 'warn' : 'info'}`;
  el.innerHTML = String(html`${ic(offline ? 'wifi-off' : 'refresh-cw')}${offline ? 'Hors connexion' : ''}${n ? html`<span>${offline ? ' · ' : ''}${n} en attente</span>` : ''}`);
}

// Barre du haut : `title` + `back` pour une page secondaire, sinon la marque de l'école.
export function top({ title = '', back: backTo = null, right = '' } = {}) {
  const el = $('#topbar'); if (!el) return;
  const brand = !title;
  const sc = school();
  mount(el, html`
    ${backTo ? html`<button class="btn ghost icon" id="back" aria-label="Retour">${ic('arrow-left')}</button>` : ''}
    ${brand ? html`<img src="assets/icons/logo.svg" alt="" width="30" height="30"><h1 class="ellipsis">${role() === 'super' ? 'Super administration' : sc?.name || 'École Intelligente'}</h1>${flag('top')}` : html`<h1 class="ellipsis">${title}</h1>`}
    <span id="netpill" class="badge warn" hidden></span>
    ${right}
    ${canFullscreen() ? html`<button class="btn ghost icon only-tab" data-fs aria-label="Plein écran" title="Plein écran (F)">${ic(fullscreenOn() ? 'minimize' : 'maximize')}</button>` : ''}
    <button class="btn ghost icon only-tab" id="disp" aria-label="Affichage" title="Affichage">${ic('monitor')}</button>
    <a class="btn ghost icon" id="bell" href="#/notifications" aria-label="Notifications" style="position:relative">${ic('bell')}<span class="navbadge" style="top:0.1875rem;left:auto;right:0.1875rem" ${N.unread ? '' : 'hidden'}>${N.unread > 9 ? '9+' : N.unread}</span></a>`);
  el.querySelector('[data-fs]')?.addEventListener('click', toggleFullscreen);
  el.querySelector('#disp')?.addEventListener('click', displaySheet);
  el.querySelector('#back')?.addEventListener('click', () => (typeof backTo === 'string' ? back(backTo) : back()));
  drawStatus();
}

export function chooseSpace() {
  const acts = active();
  const s = sheet(html`<h2>Changer d’espace</h2>
    <div class="col">
      ${acts.map((m) => html`<button class="btn block" data-m="${m.id}" style="justify-content:flex-start;min-height:3.5rem">${ic('school')}<span class="grow" style="text-align:left"><b>${m.schools?.name}</b><br><small class="muted">${roleLabel(m.role)}</small></span>${S.current?.id === m.id && S.mode !== 'super' ? ic('check') : ''}</button>`)}
      ${S.isSuper ? html`<button class="btn block" data-super style="justify-content:flex-start;min-height:3.5rem">${ic('landmark')}<span class="grow" style="text-align:left"><b>Super administration</b><br><small class="muted">Tous les établissements</small></span>${S.mode === 'super' ? ic('check') : ''}</button>` : ''}
    </div><button class="btn ghost block" data-close>Fermer</button>`);
  s.el.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]'); const su = e.target.closest('[data-super]');
    if (m) { switchSchool(m.dataset.m); s.close(); go('/accueil', { replace: true }); }
    if (su) { switchMode('super'); s.close(); go('/super', { replace: true }); }
  });
}
export { togglePresentation as fullscreenToggle } from './display.js';
export { avatar, esc };
