// Éditeur de quiz (questions à choix ou ouvertes) et correction des copies.
import { db, rpc } from '../supabase.js';
import { S, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, toast, busy, empty, skeleton, uid, badge, avatar, nf, dDateTime, sheet, esc } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';

export async function edit(ctx) {
  const id = ctx.params.id;
  top({ title: id ? 'Modifier le quiz' : 'Nouveau quiz', back: id ? `/quiz/${id}` : '/quiz' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const pairs = await D.pairs();
  let quiz = null; let qs = [];
  if (id) {
    const [a, b] = await Promise.all([db.from('quizzes').select('*').eq('id', id).maybeSingle(), db.from('quiz_questions').select('*').eq('quiz_id', id).order('position')]);
    const c = (b.data || []).length ? await db.from('quiz_keys').select('*').in('question_id', b.data.map((x) => x.id)) : { data: [] };
    quiz = a.data; const keys = new Map((c.data || []).map((k) => [k.question_id, k]));
    qs = (b.data || []).map((x) => ({ id: x.id, kind: x.kind, prompt: x.prompt, options: x.options?.length ? [...x.options] : ['', ''], points: x.points, correct: keys.get(x.id)?.correct ?? 0, explanation: keys.get(x.id)?.explanation || '' }));
  }
  if (!ctx.alive()) return;
  if (id && !quiz) return mount(ctx.el, html`<div class="page narrow">${empty('circle-help', 'Quiz introuvable', 'Il n’existe pas ou ne vous est pas accessible.', html`<a class="btn" href="#/quiz">Retour</a>`)}</div>`);
  if (!pairs.length) return mount(ctx.el, html`<div class="page narrow">${empty('users', 'Aucune classe attribuée', 'L’administration doit d’abord vous attribuer une classe et une matière.', html`<a class="btn" href="#/quiz">Retour</a>`)}</div>`);
  if (!qs.length) qs.push(blank());
  const selected = quiz ? pairs.find((p) => p.class_id === quiz.class_id && p.subject_id === quiz.subject_id && p.teacher_id === quiz.teacher_id)?.id : '';
  const draw = () => {
    mount(ctx.el.querySelector('#qs'), html`${qs.map((x, n) => html`<section class="card col" data-n="${n}">
      <div class="row between"><b>Question ${n + 1}</b><div class="row"><button type="button" class="btn small icon" data-act="up" ${n === 0 ? 'disabled' : ''} aria-label="Monter">${ic('chevron-down', 'flip')}</button><button type="button" class="btn small icon" data-act="down" ${n === qs.length - 1 ? 'disabled' : ''} aria-label="Descendre">${ic('chevron-down')}</button><button type="button" class="btn small icon outline-danger" data-act="del" aria-label="Supprimer la question">${ic('trash-2')}</button></div></div>
      <div class="grid c2"><div class="field"><label>Type</label><select class="input" data-f="kind"><option value="choice" ${x.kind === 'choice' ? 'selected' : ''}>Choix multiple</option><option value="open" ${x.kind === 'open' ? 'selected' : ''}>Réponse ouverte</option></select></div>
        <div class="field"><label>Points</label><input class="input" data-f="points" type="number" min="0.25" max="100" step="0.25" value="${x.points}"></div></div>
      <div class="field"><label>Question</label><textarea class="input" data-f="prompt" rows="2" maxlength="2000">${x.prompt}</textarea></div>
      ${x.kind === 'choice' ? html`<div class="field"><label>Réponses (cochez la bonne)</label><div class="col" style="gap:0.5rem">${x.options.map((o, k) => html`<div class="row"><input type="radio" name="c${n}" data-correct="${k}" ${x.correct === k ? 'checked' : ''} aria-label="Bonne réponse ${k + 1}"><input class="input grow" data-opt="${k}" maxlength="300" value="${o}" placeholder="Réponse ${k + 1}">${x.options.length > 2 ? html`<button type="button" class="btn small icon" data-rmopt="${k}" aria-label="Retirer">${ic('x')}</button>` : ''}</div>`)}${x.options.length < 6 ? html`<button type="button" class="btn small" data-addopt>${ic('plus')}Ajouter une réponse</button>` : ''}</div></div>` : html`<p class="muted small">L’élève écrit sa réponse ; vous la corrigerez et donnerez les points.</p>`}
      <div class="field"><label>Explication affichée après le quiz (facultatif)</label><input class="input" data-f="explanation" maxlength="2000" value="${x.explanation}"></div></section>`)}`);
  };
  mount(ctx.el, html`<div class="page narrow"><form class="card form" id="f" novalidate>
    <h1>${id ? 'Modifier le quiz' : 'Nouveau quiz'}</h1>
    <div class="field"><label for="t">Titre</label><input class="input" id="t" name="title" maxlength="140" value="${quiz?.title || ''}"></div>
    <div class="field"><label for="d">Description</label><textarea class="input" id="d" name="description" rows="2" maxlength="2000">${quiz?.description || ''}</textarea></div>
    <div class="field"><label for="p">Classe et matière</label><select class="input" id="p" name="pair" ${id ? 'disabled' : ''}>${pairs.map((p) => html`<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${p.label}</option>`)}</select></div>
    <div class="grid c2"><div class="field"><label for="m">Durée en minutes (vide = illimitée)</label><input class="input" id="m" name="minutes" type="number" min="1" max="240" value="${quiz?.duration_minutes ?? ''}"></div>
      <label class="row" style="gap:0.625rem;align-self:end;min-height:2.875rem"><input type="checkbox" name="published" ${quiz?.published ? 'checked' : ''}> Publié pour les élèves</label></div></form>
    <div id="qs" class="col"></div>
    <div class="row wrap"><button class="btn" type="button" id="addq">${ic('plus')}Ajouter une question</button><span class="grow"></span><a class="btn" href="#/quiz${id ? `/${id}` : ''}">Annuler</a><button class="btn primary" type="button" id="save">Enregistrer le quiz</button></div></div>`);
  draw();
  const qsEl = ctx.el.querySelector('#qs');
  const ofCard = (e) => qs[+e.target.closest('[data-n]').dataset.n];
  qsEl.addEventListener('input', (e) => { const x = ofCard(e); if (!x) return; const f = e.target.dataset.f; if (f) x[f] = f === 'points' ? Number(e.target.value) : e.target.value; if (e.target.dataset.opt !== undefined) x.options[+e.target.dataset.opt] = e.target.value; });
  qsEl.addEventListener('change', (e) => { const x = ofCard(e); if (!x) return; if (e.target.dataset.f === 'kind') { x.kind = e.target.value; draw(); } if (e.target.dataset.correct !== undefined) x.correct = +e.target.dataset.correct; });
  qsEl.addEventListener('click', (e) => {
    const card = e.target.closest('[data-n]'); if (!card) return; const n = +card.dataset.n; const x = qs[n];
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'del') { qs.splice(n, 1); if (!qs.length) qs.push(blank()); draw(); }
    if (act === 'up' && n > 0) { [qs[n - 1], qs[n]] = [qs[n], qs[n - 1]]; draw(); }
    if (act === 'down' && n < qs.length - 1) { [qs[n + 1], qs[n]] = [qs[n], qs[n + 1]]; draw(); }
    if (e.target.closest('[data-addopt]')) { x.options.push(''); draw(); }
    const rm = e.target.closest('[data-rmopt]'); if (rm) { const k = +rm.dataset.rmopt; x.options.splice(k, 1); if (x.correct >= x.options.length) x.correct = 0; else if (x.correct > k) x.correct--; draw(); }
  });
  ctx.el.querySelector('#addq').addEventListener('click', () => { qs.push(blank()); draw(); qsEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  ctx.el.querySelector('#save').addEventListener('click', (e) => busy(e.currentTarget, async () => {
    const f = ctx.el.querySelector('#f'); const title = f.elements.title.value.trim();
    if (!title) return toast('Donnez un titre au quiz.', 'bad');
    for (const [n, x] of qs.entries()) {
      if (!x.prompt.trim()) return toast(`La question ${n + 1} est vide.`, 'bad');
      if (!(x.points > 0)) return toast(`Indiquez les points de la question ${n + 1}.`, 'bad');
      if (x.kind === 'choice' && (x.options.filter((o) => o.trim()).length < 2 || !x.options[x.correct]?.trim())) return toast(`La question ${n + 1} doit avoir au moins deux réponses, dont la bonne.`, 'bad');
    }
    if (f.elements.published.checked === true && !qs.length) return toast('Ajoutez au moins une question.', 'bad');
    try {
      const qid = id || uid(); const link = id ? null : pairs.find((p) => p.id === f.elements.pair.value);
      const row = { title, description: f.elements.description.value.trim(), duration_minutes: f.elements.minutes.value ? Number(f.elements.minutes.value) : null, published: f.elements.published.checked };
      const r1 = id ? await db.from('quizzes').update(row).eq('id', id) : await db.from('quizzes').insert({ ...row, id: qid, school_id: schoolId(), class_id: link.class_id, subject_id: link.subject_id, teacher_id: link.teacher_id });
      if (r1.error) throw r1.error;
      const rows = qs.map((x, n) => { x.id = x.id || uid(); const opts = x.kind === 'choice' ? x.options.map((o) => o.trim()).filter(Boolean) : []; if (x.kind === 'choice') { const good = x.options[x.correct].trim(); x.correct = opts.indexOf(good); x.options = opts; } return { id: x.id, school_id: schoolId(), quiz_id: qid, position: n + 1, kind: x.kind, prompt: x.prompt.trim(), options: opts, points: x.points }; });
      if (id) { const keep = rows.map((r) => r.id); const old = await db.from('quiz_questions').select('id').eq('quiz_id', id); const gone = (old.data || []).map((r) => r.id).filter((v) => !keep.includes(v)); if (gone.length) { const d = await db.from('quiz_questions').delete().in('id', gone); if (d.error) throw d.error; } }
      const r2 = await db.from('quiz_questions').upsert(rows, { onConflict: 'id' }); if (r2.error) throw r2.error;
      const r3 = await db.from('quiz_keys').upsert(qs.map((x) => ({ question_id: x.id, school_id: schoolId(), correct: x.kind === 'choice' ? x.correct : null, explanation: x.explanation || '' })), { onConflict: 'question_id' }); if (r3.error) throw r3.error;
      toast('Quiz enregistré.', 'ok'); go(`/quiz/${qid}`, { replace: true });
    } catch (err) { toast(friendly(err), 'bad'); }
  }));
}
const blank = () => ({ id: null, kind: 'choice', prompt: '', options: ['', ''], points: 1, correct: 0, explanation: '' });

export async function attempts(ctx) {
  const id = ctx.params.id;
  top({ title: 'Copies du quiz', back: `/quiz/${id}` });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const draw = async () => {
    const { data, error } = await db.from('quiz_attempts').select('*, profiles!quiz_attempts_student_profile(full_name, avatar_path)').eq('quiz_id', id).not('finished_at', 'is', null).order('finished_at', { ascending: false });
    if (error) return mount(ctx.el, html`<div class="page narrow">${empty('inbox', 'Copies indisponibles', friendly(error))}</div>`);
    if (!ctx.alive()) return;
    mount(ctx.el, html`<div class="page narrow"><h1>Copies du quiz</h1>${data.length ? html`<div class="card"><div class="list">${data.map((t) => html`<button class="item" data-a="${t.id}" style="background:none;border:0;width:100%;text-align:left;color:inherit">${avatar(t.profiles, 's')}<span class="grow"><strong>${t.profiles?.full_name || 'Élève'}</strong><span>${dDateTime(t.finished_at)}${t.late ? ' · hors délai' : ''}</span></span>${t.needs_review ? badge('À corriger', 'warn') : badge(`${nf(t.score, 2)}/${nf(t.max_score)}`, 'ok')}</button>`)}</div></div>` : empty('inbox', 'Aucune copie', 'Les élèves n’ont pas encore passé ce quiz.')}</div>`);
    ctx.el.querySelector('.list')?.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) review(data.find((x) => x.id === b.dataset.a), draw); });
  };
  await draw();
}

function review(t, done) {
  const det = t.details || []; const opens = det.filter((x) => x.kind === 'open');
  const s = sheet(html`<h2>${t.profiles?.full_name || 'Élève'} — ${nf(t.score, 2)} / ${nf(t.max_score)}</h2>
    <form class="form" id="g">${det.map((x, n) => html`<div class="card flat col"><b>${n + 1}. ${x.prompt}</b>
      ${x.kind === 'choice' ? html`<p class="small">Réponse : ${x.answer !== null && x.answer !== undefined ? (x.options?.[x.answer] ?? '—') : 'aucune'} ${x.earned >= x.points ? badge('Juste', 'ok') : badge('Faux', 'bad')}</p>`
        : html`<p class="pre small">${x.answer || 'Aucune réponse'}</p><div class="field"><label>Points (sur ${nf(x.points)})</label><input class="input" name="${x.id}" type="number" min="0" max="${x.points}" step="0.25" value="${x.earned || 0}"></div>`}</div>`)}
    ${opens.length ? html`<div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Fermer</button><button class="btn primary" type="submit">Enregistrer les points</button></div>` : html`<button type="button" class="btn block" data-close>Fermer</button>`}</form>`);
  s.el.querySelector('#g').addEventListener('submit', async (e) => {
    e.preventDefault(); const pts = {};
    for (const x of opens) { const v = Number(e.target.elements[x.id].value); if (isNaN(v) || v < 0 || v > x.points) return toast(`Les points doivent être compris entre 0 et ${nf(x.points)}.`, 'bad'); pts[x.id] = v; }
    await busy(e.target.querySelector('[type=submit]'), async () => { try { await rpc('grade_attempt', { attempt: t.id, points_by_question: pts }); toast('Copie corrigée.', 'ok'); s.close(); done(); } catch (err) { toast(friendly(err), 'bad'); } });
  });
}
export { esc };
