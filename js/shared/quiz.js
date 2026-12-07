// Quiz : liste, passage chronométré par l'élève, résultats et corrections.
import { db, rpc } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, toast, busy, empty, skeleton, badge, nf, dDateTime, confirmBox, progress } from '../ui.js';
import { friendly, isNetworkError } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';
import * as local from '../offline.js';

const SEL = '*, subjects(name), classes(name), teacher:profiles!quizzes_teacher_profile(full_name, avatar_path)';
const LET = 'ABCDEFGH';

export async function list(ctx) {
  top({ title: 'Quiz' });
  const staff = role() !== 'student';
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  let rows, tries = [];
  try {
    const ids = await D.classIds();
    rows = ids.length || role() === 'school_admin' ? await D.q('quiz-list', () => { let b = db.from('quizzes').select(SEL).eq('school_id', schoolId()).order('created_at', { ascending: false }).limit(150); if (role() === 'student') b = b.in('class_id', ids).eq('published', true); else if (role() === 'teacher') b = b.eq('teacher_id', S.user.id); return b; }) : [];
    if (!staff && rows.length) tries = await D.q('quiz-tries', () => db.from('quiz_attempts').select('quiz_id, score, max_score, finished_at, needs_review').eq('student_id', S.user.id).not('finished_at', 'is', null));
  } catch (e) { return mount(ctx.el, html`<div class="page">${empty('circle-help', 'Quiz indisponibles', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  mount(ctx.el, html`<div class="page"><div class="section-title"><h1>Quiz</h1>${staff ? html`<a class="btn primary small" href="#/quiz/nouveau">${ic('plus')}Nouveau</a>` : ''}</div>
    ${rows.length ? html`<div class="grid auto">${rows.map((q) => { const t = tries.filter((x) => x.quiz_id === q.id); const best = t.length ? t.reduce((m, x) => ((x.score || 0) > (m.score || 0) ? x : m)) : null;
      return html`<a class="card link col" href="#/quiz/${q.id}" style="gap:0.5rem"><div class="row between"><span class="badge gold">${q.subjects?.name}</span>${staff ? (q.published ? badge('Publié', 'ok') : badge('Brouillon', 'warn')) : best ? badge(best.needs_review ? 'À corriger' : `${nf(best.score, 1)}/${nf(best.max_score)}`, best.needs_review ? 'warn' : 'ok') : badge('À faire')}</div>
        <strong class="clamp2">${q.title}</strong><span class="muted small">${q.classes?.name}${q.duration_minutes ? ` · ${q.duration_minutes} min` : ' · sans limite de temps'}</span></a>`; })}</div>`
      : empty('circle-help', staff ? 'Aucun quiz' : 'Aucun quiz disponible', staff ? 'Créez un quiz à choix multiples ou à questions ouvertes.' : 'Vos professeurs n’ont pas encore publié de quiz.')}</div>`);
}

export async function detail(ctx) {
  top({ title: 'Quiz', back: '/quiz' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const id = ctx.params.id;
  const q = await D.q(`quiz:${id}`, () => db.from('quizzes').select(SEL).eq('id', id).maybeSingle());
  if (!ctx.alive()) return;
  if (!q) return mount(ctx.el, html`<div class="page narrow">${empty('circle-help', 'Quiz introuvable', 'Il n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/quiz">Retour</a>`)}</div>`);
  const canEdit = role() === 'school_admin' || (role() === 'teacher' && q.teacher_id === S.user.id);
  const { count } = await db.from('quiz_questions').select('id', { count: 'exact', head: true }).eq('quiz_id', id);
  const info = html`<section class="card col"><div class="row"><span class="badge gold">${q.subjects?.name}</span><span class="badge">${q.classes?.name}</span>${!q.published ? badge('Brouillon', 'warn') : ''}</div>
    <h1>${q.title}</h1>${q.description ? html`<p class="pre">${q.description}</p>` : ''}
    <p class="muted small">${count ?? 0} question${count > 1 ? 's' : ''} · ${q.duration_minutes ? `${q.duration_minutes} minutes` : 'sans limite de temps'} · ${q.teacher?.full_name || ''}</p></section>`;
  if (role() !== 'student') {
    mount(ctx.el, html`<div class="page narrow">${info}${canEdit ? html`<div class="row wrap"><a class="btn primary" href="#/quiz/${id}/modifier">${ic('pencil')}Modifier les questions</a><a class="btn" href="#/quiz/${id}/copies">${ic('inbox')}Copies des élèves</a><button class="btn outline-danger" id="del">${ic('trash-2')}Supprimer</button></div>` : ''}</div>`);
    ctx.el.querySelector('#del')?.addEventListener('click', async () => {
      if (!(await confirmBox({ title: 'Supprimer ce quiz ?', text: 'Les questions et les copies seront supprimées.', ok: 'Supprimer', danger: true }))) return;
      const { error } = await db.from('quizzes').delete().eq('id', id); if (error) return toast(friendly(error), 'bad'); toast('Quiz supprimé.', 'ok'); go('/quiz');
    });
    return;
  }
  const tries = await db.from('quiz_attempts').select('*').eq('quiz_id', id).eq('student_id', S.user.id).not('finished_at', 'is', null).order('finished_at', { ascending: false }).then((r) => r.data || []);
  if (!ctx.alive()) return;
  mount(ctx.el, html`<div class="page narrow">${info}
    <button class="btn primary block" id="go">${ic('play')}${tries.length ? 'Recommencer le quiz' : 'Commencer le quiz'}</button>
    ${tries.length ? html`<section class="card col"><h3>Mes essais</h3><div class="list">${tries.map((t) => html`<button class="item" data-t="${t.id}" style="background:none;border:0;width:100%;text-align:left;color:inherit"><span class="grow"><strong>${t.needs_review ? 'En attente de correction' : `${nf(t.score, 2)} / ${nf(t.max_score)}`}</strong><span>${dDateTime(t.finished_at)}${t.late ? ' · hors délai' : ''}</span></span>${ic('chevron-right')}</button>`)}</div></section>` : ''}</div>`);
  ctx.el.querySelector('#go').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    try { const attempt = await rpc('start_quiz', { quiz: id }); await run(ctx, q, attempt); } catch (err) { toast(friendly(err), 'bad'); }
  }));
  ctx.el.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) result(ctx, q, tries.find((t) => t.id === b.dataset.t)); });
}

async function run(ctx, q, attempt) {
  const { data: qs, error } = await db.from('quiz_questions').select('id, position, kind, prompt, options, points').eq('quiz_id', q.id).order('position');
  if (error) throw error;
  const key = `quiz:${attempt.id}`; const answers = (await local.loadDraft(key)) || {};
  const end = q.duration_minutes ? new Date(attempt.started_at).getTime() + q.duration_minutes * 60000 : null;
  let i = 0; let timer = null; let sending = false;
  top({ title: q.title });
  const left = () => (end ? Math.max(0, Math.round((end - Date.now()) / 1000)) : null);
  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const submit = async (auto) => {
    if (sending) return; sending = true; clearInterval(timer);
    try {
      const done = await rpc('submit_quiz', { attempt: attempt.id, given: answers });
      local.dropDraft(key); toast(auto ? 'Temps écoulé : vos réponses ont été envoyées.' : 'Quiz terminé.', 'ok'); result(ctx, q, done);
    } catch (e) {
      sending = false;
      toast(isNetworkError(e) ? 'Pas de connexion : vos réponses sont gardées sur l’appareil, réessayez dès que le réseau revient.' : friendly(e), 'bad');
      if (end) timer = setInterval(tick, 1000);
    }
  };
  const draw = () => {
    const x = qs[i]; const a = answers[x.id]; const t = left();
    mount(ctx.el, html`<div class="page narrow">
      <div class="row between"><span class="muted small">Question ${i + 1} sur ${qs.length}</span>${x.points ? html`<span class="badge">${nf(x.points)} pt${x.points > 1 ? 's' : ''}</span>` : ''}</div>
      ${progress(((i + 1) / qs.length) * 100)}
      ${t !== null ? html`<div class="timer ${t < 60 ? 'low' : ''}" id="tm" style="--p:${Math.round((t / (q.duration_minutes * 60)) * 100)}" role="timer" aria-label="Temps restant"><b>${fmt(t)}</b></div>` : ''}
      <section class="card col"><h2 style="font-size:1.2rem">${x.prompt}</h2>
        ${x.kind === 'choice' ? html`<div class="col" role="group" aria-label="Réponses possibles">${(x.options || []).map((o, k) => html`<button class="option" data-o="${k}" aria-pressed="${a === k}"><span class="letter">${LET[k]}</span><span class="grow">${o}</span></button>`)}</div>`
          : html`<textarea class="input" id="open" rows="6" maxlength="4000" placeholder="Écrivez votre réponse…" aria-label="Votre réponse">${a || ''}</textarea>`}</section>
      <div class="row between"><button class="btn" id="pv" ${i === 0 ? 'disabled' : ''}>${ic('arrow-left')}Précédente</button>${i < qs.length - 1 ? html`<button class="btn primary" id="nx">Suivante${ic('chevron-right')}</button>` : html`<button class="btn primary" id="fin">${ic('check')}Terminer</button>`}</div></div>`);
    ctx.el.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => { answers[x.id] = +b.dataset.o; local.saveDraft(key, answers); draw(); }));
    ctx.el.querySelector('#open')?.addEventListener('input', (e) => { answers[x.id] = e.target.value; local.saveDraft(key, answers); });
    ctx.el.querySelector('#pv')?.addEventListener('click', () => { i--; draw(); });
    ctx.el.querySelector('#nx')?.addEventListener('click', () => { i++; draw(); });
    ctx.el.querySelector('#fin')?.addEventListener('click', async () => {
      const missing = qs.filter((z) => answers[z.id] === undefined || answers[z.id] === '').length;
      if (await confirmBox({ title: 'Terminer le quiz ?', text: missing ? `${missing} question${missing > 1 ? 's sont restées sans réponse.' : ' est restée sans réponse.'}` : 'Vos réponses seront envoyées.', ok: 'Terminer' })) submit(false);
    });
  };
  const tick = () => {
    const t = left(); if (t === null) return;
    if (t <= 0) return submit(true);
    const tm = ctx.el.querySelector('#tm'); if (tm) { tm.style.setProperty('--p', Math.round((t / (q.duration_minutes * 60)) * 100)); tm.classList.toggle('low', t < 60); tm.querySelector('b').textContent = fmt(t); }
  };
  ctx.onLeave(() => clearInterval(timer));
  if (end) timer = setInterval(tick, 1000);
  draw();
}

export function result(ctx, q, t) {
  top({ title: q.title, back: '/quiz' });
  const det = Array.isArray(t.details) ? t.details : [];
  mount(ctx.el, html`<div class="page narrow">
    <section class="card col" style="text-align:center"><span class="muted">Votre résultat</span><span class="bignum gold" style="font-size:2.6rem">${nf(t.score, 2)} / ${nf(t.max_score)}</span>
      ${t.needs_review ? html`<div class="banner">${ic('clock')}Certaines réponses ouvertes attendent la correction du professeur : la note peut encore évoluer.</div>` : ''}
      ${t.late ? html`<div class="banner">${ic('timer')}Terminé après le temps prévu.</div>` : ''}
      <div class="row wrap" style="justify-content:center"><a class="btn" href="#/quiz">Tous les quiz</a><a class="btn primary" href="#/quiz/${q.id}" id="again">Retour au quiz</a></div></section>
    ${det.map((x, n) => html`<section class="card col"><div class="row between"><b>Question ${n + 1}</b><span class="badge ${x.earned >= x.points ? 'ok' : x.earned > 0 ? 'warn' : x.kind === 'open' && t.needs_review ? 'info' : 'bad'}">${nf(x.earned, 2)} / ${nf(x.points)}</span></div><p>${x.prompt}</p>
      ${x.kind === 'choice' ? html`<div class="col">${(x.options || []).map((o, k) => html`<div class="option ${k === x.correct ? 'right' : k === x.answer ? 'wrong' : ''}"><span class="letter">${LET[k]}</span><span class="grow">${o}</span>${k === x.correct ? ic('check') : k === x.answer ? ic('x') : ''}</div>`)}</div>`
        : html`<div class="card flat"><p class="small muted">Votre réponse</p><p class="pre">${x.answer || 'Aucune réponse'}</p></div>`}
      ${x.explanation ? html`<p class="muted small"><b>Explication :</b> ${x.explanation}</p>` : ''}</section>`)}</div>`);
  ctx.el.querySelector('#again')?.addEventListener('click', (e) => { e.preventDefault(); detail(ctx); });
}
