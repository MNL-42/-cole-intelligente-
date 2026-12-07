// Notifications : compteur, alertes instantanées et page « Notifications ».
import { db } from './supabase.js';
import { S, schoolId } from './auth.js';
import { live } from './live.js';
import * as local from './offline.js';
import { html, ic, toast, empty, dRel, mount, skeleton } from './ui.js';
import { go } from './router.js';

export const N = { unread: 0, byKind: {} };
const subs = new Set();
export const onNotif = (fn) => { subs.add(fn); return () => subs.delete(fn); };
let stop = null; let started = null;

const ICONS = { sos: 'triangle-alert', message: 'message-circle', devoir: 'clipboard-list', note: 'badge-check', copie: 'inbox', quiz: 'circle-help', annonce: 'megaphone', adhesion: 'user-check', parent: 'users', ecole: 'school' };

export async function refreshCount() {
  if (!S.user) return;
  try {
    const { data, error } = await db.from('notifications').select('kind').eq('user_id', S.user.id).is('read_at', null).limit(500);
    if (error) throw error;
    N.unread = data.length; N.byKind = {};
    data.forEach((r) => { N.byKind[r.kind] = (N.byKind[r.kind] || 0) + 1; });
    subs.forEach((fn) => fn(N));
  } catch { /* hors connexion : on garde les derniers chiffres */ }
}
export function start() {
  if (!S.user || started === S.user.id) return;
  stopAll(); started = S.user.id;
  refreshCount();
  stop = live('notifications', `user_id=eq.${S.user.id}`, (p) => {
    if (p?.eventType === 'INSERT' && p.new) toast(p.new.title, 'ok');
    refreshCount();
  }, { poll: 30000 });
}
export function stopAll() { stop?.(); stop = null; started = null; N.unread = 0; N.byKind = {}; subs.forEach((fn) => fn(N)); }

export async function markAll() {
  await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', S.user.id).is('read_at', null);
  await refreshCount();
}

export async function page(ctx) {
  const { top } = await import('./layout.js');
  top({ title: 'Notifications', back: '/accueil' });
  mount(ctx.el, html`<div class="page narrow"><div class="section-title"><h1>Notifications</h1><button class="btn small" id="all">Tout marquer comme lu</button></div><div id="l">${skeleton(4)}</div></div>`);
  const load = async () => {
    const rows = await local.cached(`notifs:${S.user.id}`, () => db.from('notifications').select('*').eq('user_id', S.user.id).order('created_at', { ascending: false }).limit(60));
    if (!ctx.alive()) return;
    mount(ctx.el.querySelector('#l'), rows.length ? html`<div class="card"><div class="list">${rows.map((n) => html`
      <a class="item" href="${n.link || '#/accueil'}" data-id="${n.id}">
        <span class="icobox s ${n.read_at ? '' : 'c-or'}">${ic(ICONS[n.kind] || 'bell')}</span>
        <span class="grow"><strong>${n.title}</strong>${n.body ? html`<span class="clamp2">${n.body}</span>` : ''}<span>${dRel(n.created_at)}</span></span>
        ${n.read_at ? '' : html`<span class="dot ok" title="Non lue"></span>`}
      </a>`)}</div></div>` : empty('bell', 'Aucune notification', 'Vous serez prévenu ici des réponses SOS, des messages, des devoirs et des annonces.'));
  };
  await load();
  ctx.el.querySelector('#all').addEventListener('click', async (e) => { e.currentTarget.classList.add('busy'); await markAll(); await load(); e.currentTarget.classList.remove('busy'); });
  ctx.el.addEventListener('click', async (e) => {
    const a = e.target.closest('a[data-id]'); if (!a) return;
    e.preventDefault();
    await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', a.dataset.id);
    refreshCount();
    const href = a.getAttribute('href') || '#/accueil';
    if (href.startsWith('#/')) go(href.slice(1));
  });
  const off = live('notifications', `user_id=eq.${S.user.id}`, () => load(), { poll: 30000 });
  ctx.onLeave(off);
}
export { schoolId };
