// SOS : un élève bloqué demande de l'aide à un professeur de sa classe ; suivi par statut, en temps réel.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, uid, toast, busy, formData, setFieldError, clearErrors, empty, skeleton, badge, avatar, dRel, dDateTime, confirmBox, size } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';
import { live } from '../live.js';
import * as local from '../offline.js';
import * as F from '../files.js';
import { thread as chatThread } from './chat.js';

export const STATUS = { pending: ['En attente', 'warn'], in_progress: ['En cours', 'info'], resolved: ['Résolue', 'ok'] };
const sBadge = (s) => badge(STATUS[s]?.[0] || s, STATUS[s]?.[1] || '');
const SEL = '*, subjects(name,color), classes(name), student:profiles!sos_student_profile(full_name, avatar_path), teacher:profiles!sos_teacher_profile(full_name, avatar_path)';

export async function home(ctx) {
  top({ title: 'SOS' });
  const isStudent = role() === 'student';
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  let filter = isStudent ? 'all' : 'pending'; let rows = []; let sent = new Set();
  const load = async () => {
    const q = () => { let b = db.from('sos_requests').select(SEL).eq('school_id', schoolId()).order('updated_at', { ascending: false }).limit(150); b = isStudent ? b.eq('student_id', S.user.id) : b.eq('teacher_id', S.user.id); return b; };
    rows = await D.q('sos-list', q);
  };
  const draw = async () => {
    if (!ctx.alive()) return;
    const pend = isStudent ? await local.pending((it) => it.type === 'sos_request') : [];
    const have = new Set(rows.map((r) => r.id));
    sent.forEach((id) => { if (have.has(id)) { sent.delete(id); toast('Votre demande SOS a bien été envoyée.', 'ok'); } });
    pend.forEach((p) => sent.add(p.id));
    const shown = rows.filter((r) => filter === 'all' || r.status === filter);
    const count = (s) => rows.filter((r) => r.status === s).length;
    const host = ctx.el.querySelector('#list'); if (!host) return;
    mount(host, html`
      ${pend.filter((p) => !have.has(p.id)).map((p) => html`<div class="card row" style="gap:0.75rem;border-style:dashed"><span class="icobox c-or">${ic('clock')}</span><div class="grow"><strong class="clamp2">${p.payload.description}</strong><span class="muted small">${p.state === 'failed' ? 'L’envoi a échoué' : 'En attente d’envoi : elle partira dès que la connexion revient.'}</span></div>
        ${p.state === 'failed' ? html`<button class="btn small" data-retry>Réessayer</button><button class="btn small ghost" data-drop="${p.id}" aria-label="Supprimer">${ic('trash-2')}</button>` : ''}</div>`)}
      ${shown.length ? html`<div class="col">${shown.map((r) => html`<a class="card link row" href="#/sos/${r.id}" style="gap:0.75rem">
        ${isStudent ? html`<span class="icobox c-ro">${ic('triangle-alert')}</span>` : avatar(r.student, '')}
        <span class="grow"><strong class="clamp2" style="display:block">${r.description}</strong>
          <span class="muted small">${isStudent ? `${r.teacher?.full_name || 'Professeur'} · ` : `${r.student?.full_name || 'Élève'} · ${r.classes?.name || ''} · `}${r.subjects?.name || ''} · ${dRel(r.updated_at)}</span></span>
        ${sBadge(r.status)}</a>`)}</div>`
        : pend.length ? '' : empty(isStudent ? 'circle-help' : 'inbox', isStudent ? 'Aucune demande' : 'Aucune demande ici', isStudent ? 'Quand vous êtes bloqué sur un exercice ou une leçon, demandez de l’aide à votre professeur.' : filter === 'pending' ? 'Aucun élève n’attend de réponse pour le moment.' : 'Rien à afficher pour ce filtre.')}`);
    ctx.el.querySelectorAll('[data-f]').forEach((b) => { const k = b.dataset.f; b.setAttribute('aria-pressed', String(k === filter)); const n = k === 'all' ? rows.length : count(k); const c = b.querySelector('.n'); if (c) c.textContent = n ? ` ${n}` : ''; });
  };
  try { await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('triangle-alert', 'SOS indisponible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  mount(ctx.el, html`<div class="page narrow">
    ${isStudent ? html`<section class="sos-hero"><span class="alert">${ic('triangle-alert')}</span><h1>SOS</h1><p class="muted">Besoin d’aide ? Envoyez votre question à un professeur : il vous répond ici.</p>
      <a class="btn danger block" href="#/sos/nouveau" style="max-width:21.25rem">${ic('send')}Demander de l’aide</a></section>`
      : html`<div class="section-title"><h1>Demandes SOS</h1></div>`}
    <div class="chips" role="group" aria-label="Filtrer par statut">${[['all', 'Toutes'], ['pending', 'En attente'], ['in_progress', 'En cours'], ['resolved', 'Résolues']].map(([k, l]) => html`<button class="chip" data-f="${k}" aria-pressed="${k === filter}">${l}<span class="n"></span></button>`)}</div>
    <div id="list" class="col"></div></div>`);
  await draw();
  ctx.el.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-f]'); if (f) { filter = f.dataset.f; draw(); }
    if (e.target.closest('[data-retry]')) { await local.retryFailed(); toast('Nouvel essai d’envoi…'); }
    const d = e.target.closest('[data-drop]'); if (d) { await local.discard(d.dataset.drop); draw(); }
  });
  const reload = async () => { try { await load(); } catch { /* données déjà affichées conservées */ } draw(); };
  ctx.onLeave(live('sos_requests', isStudent ? `student_id=eq.${S.user.id}` : `teacher_id=eq.${S.user.id}`, reload, { poll: 15000 }));
  ctx.onLeave(local.onOutbox(reload));
}

export async function create(ctx) {
  top({ title: 'Demander de l’aide', back: '/sos' });
  mount(ctx.el, html`<div class="page tiny">${skeleton(3)}</div>`);
  const ids = await D.classIds();
  const links = (await D.teacherLinks()).filter((l) => ids.includes(l.class_id));
  if (!ctx.alive()) return;
  if (!links.length) return mount(ctx.el, html`<div class="page tiny">${empty('user-x', 'Aucun professeur disponible', 'Vous pourrez envoyer une demande dès que l’école vous aura placé dans une classe et attribué des professeurs.', html`<a class="btn" href="#/sos">Retour</a>`)}</div>`);
  const files = [];
  mount(ctx.el, html`<div class="page tiny">
    <form class="card form" id="f" novalidate>
      <div class="field"><label for="who">À qui voulez-vous demander de l’aide ?</label>
        <select class="input" id="who" name="link" required><option value="">Choisir un professeur et une matière</option>${links.map((l) => html`<option value="${l.id}">${l.subjects?.name} — ${l.profiles?.full_name || 'Professeur'} (${l.classes?.name})</option>`)}</select></div>
      <div class="field"><label for="d">Quelle est votre difficulté ?</label><textarea class="input" id="d" name="description" rows="5" maxlength="4000" placeholder="Expliquez ce que vous n’arrivez pas à faire…" required></textarea></div>
      <div class="field"><span class="label">Photo ou document (facultatif, 3 fichiers maximum)</span>
        <div class="row wrap"><label class="btn small" style="cursor:pointer">${ic('camera')}Prendre une photo<input type="file" id="cam" accept="image/*" capture="environment" hidden></label>
          <label class="btn small" style="cursor:pointer">${ic('paperclip')}Joindre un fichier<input type="file" id="pick" accept="image/*,application/pdf,video/*" multiple hidden></label></div>
        <div id="chosen" class="col" style="gap:0.375rem"></div></div>
      <button class="btn danger block" type="submit">${ic('send')}Envoyer ma demande</button>
      <p class="muted small">Votre demande est enregistrée sur l’appareil et envoyée dès que la connexion le permet.</p>
    </form></div>`);
  const f = ctx.el.querySelector('#f'); const box = ctx.el.querySelector('#chosen');
  const redraw = () => mount(box, html`${files.map((x, i) => html`<div class="row small" style="gap:0.5rem">${ic('paperclip')}<span class="grow ellipsis">${x.name}</span><span class="muted">${size(x.size)}</span><button type="button" class="btn ghost small icon" data-rm="${i}" aria-label="Retirer ${x.name}">${ic('x')}</button></div>`)}`);
  const add = (list) => { for (const x of list) { if (files.length >= 3) { toast('Trois fichiers au maximum.'); break; } files.push(x); } redraw(); };
  f.querySelector('#cam').addEventListener('change', (e) => { add([...e.target.files]); e.target.value = ''; });
  f.querySelector('#pick').addEventListener('change', (e) => { add([...e.target.files]); e.target.value = ''; });
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { files.splice(+b.dataset.rm, 1); redraw(); } });
  const draft = 'draft:sos-new';
  local.loadDraft(draft).then((v) => { if (v && !f.elements.description.value) f.elements.description.value = v; });
  f.elements.description.addEventListener('input', (e) => local.saveDraft(draft, e.target.value));
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    const link = links.find((l) => l.id === d.link);
    if (!link) return setFieldError(f, 'link', 'Choisissez un professeur.');
    if (!d.description) return setFieldError(f, 'description', 'Décrivez votre difficulté.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try {
        const prepared = []; for (const x of files) { const p = await F.prepare(x); prepared.push({ name: p.name, blob: p, mime: p.type }); }
        const id = uid();
        await local.queue('sos_request', id, { school_id: schoolId(), student_id: S.user.id, teacher_id: link.teacher_id, class_id: link.class_id, subject_id: link.subject_id, description: d.description, files: prepared, message_ids: prepared.map(() => uid()) });
        local.dropDraft(draft);
        toast('Demande enregistrée : envoi en cours…');
        go('/sos');
      } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}

// La page d'une demande : fiche + discussion.
export async function thread(ctx) {
  top({ title: 'Demande SOS', back: '/sos' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const id = ctx.params.id;
  let req = await D.q(`sos:${id}`, () => db.from('sos_requests').select(SEL).eq('id', id).maybeSingle());
  if (!ctx.alive()) return;
  if (!req) {
    const pend = await local.pending((it) => it.type === 'sos_request' && it.id === id);
    return mount(ctx.el, html`<div class="page narrow">${pend.length ? empty('clock', 'En attente d’envoi', 'Votre demande partira dès que la connexion revient.', html`<a class="btn" href="#/sos">Retour</a>`) : empty('triangle-alert', 'Demande introuvable', 'Elle n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/sos">Retour</a>`)}</div>`);
  }
  const me = S.user.id; const isTeacher = req.teacher_id === me && role() === 'teacher'; const isStudent = req.student_id === me && role() === 'student';
  const names = { [req.student_id]: req.student?.full_name || 'Élève', [req.teacher_id]: req.teacher?.full_name || 'Professeur' };
  mount(ctx.el, html`<div class="page narrow">
    <section class="card col" id="head"></section>
    <section id="th"></section></div>`);
  const head = ctx.el.querySelector('#head');
  const drawHead = () => {
    mount(head, html`<div class="row between wrap"><div class="row"><span class="badge gold">${req.subjects?.name}</span><span class="badge">${req.classes?.name}</span></div>${sBadge(req.status)}</div>
      <div class="row" style="gap:0.75rem">${avatar(isStudent ? req.teacher : req.student, '')}<div class="grow"><strong>${isStudent ? req.teacher?.full_name : req.student?.full_name}</strong><div class="muted small">${isStudent ? 'Professeur' : 'Élève'} · ${dDateTime(req.created_at)}</div></div></div>
      <p class="pre">${req.description}</p>
      ${isTeacher && req.status !== 'resolved' ? html`<button class="btn primary" id="res">${ic('circle-check')}Marquer comme résolue</button>` : ''}
      ${isTeacher && req.status === 'resolved' ? html`<button class="btn" id="reopen">${ic('rotate-ccw')}Rouvrir la demande</button>` : ''}
      ${isStudent && req.status !== 'resolved' ? html`<button class="btn" id="res">${ic('circle-check')}J’ai compris, clore la demande</button>` : ''}
      ${req.status === 'resolved' ? html`<p class="muted small">Résolue ${dRel(req.resolved_at || req.updated_at)}. ${isStudent ? 'Écrire de nouveau rouvrira la demande.' : ''}</p>` : ''}`);
  };
  drawHead();
  const setStatus = async (status, btn) => busy(btn, async () => {
    const { error } = await db.from('sos_requests').update({ status }).eq('id', id);
    if (error) return toast(friendly(error), 'bad');
    req = { ...req, status, resolved_at: status === 'resolved' ? new Date().toISOString() : null }; drawHead();
    toast(status === 'resolved' ? 'Demande marquée comme résolue.' : 'Demande rouverte.', 'ok');
  });
  head.addEventListener('click', (e) => {
    const r = e.target.closest('#res'); if (r) setStatus('resolved', r);
    const o = e.target.closest('#reopen'); if (o) setStatus('in_progress', o);
  });
  ctx.onLeave(live('sos_requests', `id=eq.${id}`, async () => { try { const { data } = await db.from('sos_requests').select(SEL).eq('id', id).maybeSingle(); if (data) { req = data; drawHead(); } } catch { /* ignoré */ } }, { poll: 15000 }));
  chatThread(ctx, { host: ctx.el.querySelector('#th'), table: 'sos_messages', fk: 'sos_id', id, outType: 'sos_message', canSend: isTeacher || isStudent, who: (s) => (role() === 'school_admin' ? names[s] : ''), emptyText: 'La discussion commence ici : le professeur répondra dès que possible.', readOnlyText: 'Vous consultez cette demande en lecture seule.' }).first();
  // Marque les notifications de cette demande comme lues.
  db.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', me).eq('link', `#/sos/${id}`).is('read_at', null).then(() => import('../notifications.js').then((m) => m.refreshCount()));
}
