// Messagerie : conversations privées entre personnes d'un même établissement (règles appliquées par la base).
import { db, rpc } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, toast, empty, skeleton, avatar, dRel, debounce, badge } from '../ui.js';
import { friendly } from '../errors.js';
import { roleLabel, canMessage } from '../permissions.js';
import { top } from '../layout.js';
import { go, query } from '../router.js';
import { live } from '../live.js';
import { thread as chatThread } from './chat.js';

const other = (c) => (c.member_a === S.user.id ? c.b : c.a);
const ROLE = { parent: ['Parent', 'gold'], student: ['Élève', 'info'], teacher: ['Professeur', 'ok'], school_admin: ['Administration', 'warn'] };
const roleBadge = (peer) => (peer ? badge(ROLE[peer.role]?.[0] || peer.role, ROLE[peer.role]?.[1] || '') : '');
const loadPeers = async () => { try { return (await D.q('convs-peers', () => db.rpc('conversation_peers', { school: schoolId() }))) || []; } catch { return []; } };
const otherId = (c) => (c.member_a === S.user.id ? c.member_b : c.member_a);

export async function list(ctx) {
  top({ title: 'Messages' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  let convs = []; let last = new Map(); let unread = new Map(); let peers = new Map();
  const load = async () => {
    convs = await D.q('convs', () => db.from('conversations').select('*, a:profiles!conversations_a_profile(full_name, avatar_path), b:profiles!conversations_b_profile(full_name, avatar_path)').eq('school_id', schoolId()).order('last_message_at', { ascending: false }).limit(100));
    const ids = convs.map((c) => c.id);
    last = new Map(); unread = new Map(); peers = new Map((await loadPeers()).map((x) => [x.conversation_id, x]));
    if (!ids.length) return;
    const [msgs, un] = await Promise.all([
      D.q('convs-last', () => db.from('messages').select('conversation_id, body, attachment_name, sender_id, created_at').in('conversation_id', ids).order('created_at', { ascending: false }).limit(250)),
      D.q('convs-unread', () => db.from('messages').select('conversation_id').in('conversation_id', ids).neq('sender_id', S.user.id).is('read_at', null).limit(500)),
    ]);
    msgs.forEach((m) => { if (!last.has(m.conversation_id)) last.set(m.conversation_id, m); });
    un.forEach((m) => unread.set(m.conversation_id, (unread.get(m.conversation_id) || 0) + 1));
  };
  try { await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('message-circle', 'Messagerie indisponible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  const can = canMessage();
  let term = '';
  const draw = () => {
    const rows = convs.filter((c) => !term || (other(c)?.full_name || '').toLowerCase().includes(term));
    mount(ctx.el.querySelector('#rows'), rows.length ? html`<div class="col">${rows.map((c) => {
      const m = last.get(c.id); const n = unread.get(c.id) || 0; const p = other(c);
      return html`<a class="convo" href="#/messages/${c.id}">${avatar(p, '')}<span class="grow" style="min-width:0"><span class="row" style="gap:0.375rem;min-width:0"><strong class="ellipsis">${p?.full_name || 'Utilisateur'}</strong>${roleBadge(peers.get(c.id))}</span>
        <span class="muted small ellipsis" style="display:block">${m ? `${m.sender_id === S.user.id ? 'Vous : ' : ''}${m.body || (m.attachment_name ? `Pièce jointe : ${m.attachment_name}` : '')}` : 'Aucun message'}</span></span>
        <span class="col" style="align-items:flex-end;gap:0.25rem"><span class="muted small">${m ? dRel(m.created_at) : ''}</span>${n ? html`<span class="badge unread">${n}</span>` : ''}</span></a>`;
    })}</div>` : empty('message-circle', convs.length ? 'Aucun résultat' : 'Aucune conversation', convs.length ? 'Essayez un autre nom.' : can ? 'Écrivez à un professeur, à l’administration ou à un autre membre de votre école.' : 'La messagerie n’est pas ouverte pour votre profil dans cet établissement.'));
  };
  mount(ctx.el, html`<div class="page narrow">
    <div class="section-title"><h1>Messages</h1>${can ? html`<a class="btn primary small" href="#/messages/nouveau">${ic('plus')}Nouveau</a>` : ''}</div>
    ${!can ? html`<div class="banner info">${ic('info')}${role() === 'parent' ? 'Votre école n’autorise pas encore les parents à écrire aux professeurs.' : 'Votre école a désactivé les messages entre élèves et professeurs.'}</div>` : ''}
    ${convs.length > 5 ? html`<div class="input-icon">${ic('search')}<input class="input" id="s" type="search" placeholder="Rechercher une conversation…" aria-label="Rechercher une conversation"></div>` : ''}
    <div id="rows"></div></div>`);
  draw();
  ctx.el.querySelector('#s')?.addEventListener('input', debounce((e) => { term = e.target.value.trim().toLowerCase(); draw(); }, 150));
  const reload = async () => { try { await load(); draw(); } catch { /* ignoré */ } };
  ctx.onLeave(live('messages', `school_id=eq.${schoolId()}`, reload, { poll: 12000 }));
}

export async function create(ctx) {
  top({ title: 'Nouveau message', back: '/messages' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  if (!canMessage()) return mount(ctx.el, html`<div class="page narrow">${empty('lock', 'Messagerie fermée', 'Votre établissement n’autorise pas ce type de message pour votre profil.', html`<a class="btn" href="#/messages">Retour</a>`)}</div>`);
  let contacts;
  try { contacts = await D.q('contacts', async () => { try { return { data: await rpc('list_contacts', { school: schoolId() }) }; } catch (error) { return { error }; } }); }
  catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('message-circle', 'Contacts indisponibles', friendly(e), html`<a class="btn" href="#/messages">Retour</a>`)}</div>`); }
  if (!ctx.alive()) return;
  const start = async (uid) => {
    try { const id = await rpc('start_conversation', { school: schoolId(), other: uid }); go(`/messages/${id}`, { replace: true }); }
    catch (e) { toast(friendly(e), 'bad'); }
  };
  const direct = query().get('avec');
  if (direct && contacts.some((c) => c.user_id === direct)) return start(direct);
  const groups = [['teacher', 'Professeurs'], ['school_admin', 'Administration'], ['student', 'Élèves'], ['parent', 'Parents']];
  let term = '';
  const draw = () => {
    const rows = contacts.filter((c) => !term || c.full_name.toLowerCase().includes(term));
    mount(ctx.el.querySelector('#rows'), rows.length ? html`${groups.map(([r, label]) => { const g = rows.filter((c) => c.role === r); return g.length ? html`<div class="card"><h3>${label}</h3><div class="list">${g.map((c) => html`<button class="item" data-u="${c.user_id}" style="background:none;border:0;width:100%;text-align:left;color:inherit">${avatar({ full_name: c.full_name, avatar_path: c.avatar_path }, '')}<span class="grow"><strong>${c.full_name}</strong><span>${c.detail || roleLabel(c.role)}</span></span>${ic('message-circle')}</button>`)}</div></div>` : ''; })}`
      : empty('users', 'Personne à contacter', contacts.length ? 'Aucun nom ne correspond.' : 'Il n’y a pour l’instant aucun contact disponible pour vous dans cet établissement.'));
  };
  mount(ctx.el, html`<div class="page narrow"><h1>Nouveau message</h1><p class="muted">Vous pouvez écrire aux personnes de votre établissement autorisées pour votre profil.</p>
    <div class="input-icon">${ic('search')}<input class="input" id="s" type="search" placeholder="Rechercher un nom…" aria-label="Rechercher un contact"></div><div id="rows" class="col"></div></div>`);
  draw();
  ctx.el.querySelector('#s').addEventListener('input', debounce((e) => { term = e.target.value.trim().toLowerCase(); draw(); }, 150));
  ctx.el.addEventListener('click', (e) => { const b = e.target.closest('[data-u]'); if (b && !b.classList.contains('busy')) { b.classList.add('busy'); start(b.dataset.u).finally(() => b.classList.remove('busy')); } });
}

export async function thread(ctx) {
  top({ title: 'Conversation', back: '/messages' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const id = ctx.params.id;
  const conv = await D.q(`conv:${id}`, () => db.from('conversations').select('*, a:profiles!conversations_a_profile(full_name, avatar_path), b:profiles!conversations_b_profile(full_name, avatar_path)').eq('id', id).maybeSingle());
  if (!ctx.alive()) return;
  if (!conv) return mount(ctx.el, html`<div class="page narrow">${empty('message-circle', 'Conversation introuvable', 'Elle n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/messages">Retour</a>`)}</div>`);
  const who = other(conv)?.full_name || 'Utilisateur';
  top({ title: who, back: '/messages' });
  const peer = (await loadPeers()).find((x) => x.conversation_id === id);
  if (!ctx.alive()) return;
  mount(ctx.el, html`<div class="page narrow">${peer ? html`<div class="card flat row" style="gap:0.625rem">${avatar({ full_name: who, avatar_path: peer.avatar_path }, 's')}${roleBadge(peer)}<span class="small grow">${peer.detail}</span></div>` : ''}<div id="th"></div></div>`);
  let marking = false;
  const markRead = async (rows) => {
    if (marking || !rows.some((m) => m.sender_id !== S.user.id && !m.read_at)) return;
    marking = true;
    try { await rpc('mark_read', { conversation: id }); import('../notifications.js').then((m) => m.refreshCount()); } catch { /* sera retenté au prochain message */ } finally { marking = false; }
  };
  // L'envoi est possible tant que la base l'autorise ; en cas de refus (règles modifiées), le message reste « en échec ».
  chatThread(ctx, { host: ctx.el.querySelector('#th'), table: 'messages', fk: 'conversation_id', id, outType: 'message', canSend: true, showRead: true, onRows: markRead, emptyText: `Dites bonjour à ${who}.` }).first();
}
export { otherId, badge };
