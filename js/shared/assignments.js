// Devoirs, interrogations et examens : liste, remise par l'élève, correction par le professeur.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, rich, toast, busy, formData, setFieldError, clearErrors, empty, skeleton, badge, avatar, dueIn, dDate, dDateTime, grade, nf, confirmBox, sheet, size } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';
import { live } from '../live.js';
import * as local from '../offline.js';
import * as F from '../files.js';

export const KINDS = { devoir: 'Devoir', interrogation: 'Interrogation', examen: 'Examen' };
const SEL = '*, subjects(name,color), classes(name), teacher:profiles!assignments_teacher_profile(full_name, avatar_path)';

export async function list(ctx) {
  top({ title: 'Devoirs' });
  const staff = role() !== 'student';
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  let rows, subs;
  try {
    const ids = await D.classIds();
    rows = ids.length || role() === 'school_admin' ? await D.q('assign-list', () => { let b = db.from('assignments').select(SEL).eq('school_id', schoolId()).order('due_at', { ascending: false }).limit(200); if (role() === 'student') b = b.in('class_id', ids).eq('published', true); else if (role() === 'teacher') b = b.eq('teacher_id', S.user.id); return b; }) : [];
    const aids = rows.map((a) => a.id);
    subs = aids.length ? await D.q('assign-subs', () => { let b = db.from('submissions').select('assignment_id, student_id, submitted_at, score, graded_at').in('assignment_id', aids).limit(3000); if (!staff) b = b.eq('student_id', S.user.id); return b; }) : [];
  } catch (e) { return mount(ctx.el, html`<div class="page">${empty('clipboard-list', 'Devoirs indisponibles', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  let tab = staff ? 'all' : 'todo'; let kind = '';
  const state = (a) => { const s = subs.find((x) => x.assignment_id === a.id); return s?.graded_at ? 'graded' : s?.submitted_at ? 'done' : 'todo'; };
  const draw = () => {
    let shown = rows.filter((a) => !kind || a.kind === kind);
    if (!staff) shown = shown.filter((a) => state(a) === tab);
    if (!staff && tab === 'todo') shown = [...shown].sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
    mount(ctx.el.querySelector('#rows'), shown.length ? html`<div class="grid auto">${shown.map((a) => {
      const du = dueIn(a.due_at); const st = state(a); const mine = subs.find((x) => x.assignment_id === a.id);
      const toGrade = staff ? subs.filter((x) => x.assignment_id === a.id && x.submitted_at && !x.graded_at).length : 0;
      const handed = staff ? subs.filter((x) => x.assignment_id === a.id && x.submitted_at).length : 0;
      return html`<a class="card link col" href="#/devoirs/${a.id}" style="gap:0.5rem"><div class="row between"><span class="badge ${a.kind === 'devoir' ? '' : 'gold'}">${KINDS[a.kind]}</span>${staff ? (a.published ? '' : badge('Brouillon', 'warn')) : st === 'graded' ? badge(`${grade(mine.score, a.max_score)}`, 'ok') : st === 'done' ? badge('Rendu', 'info') : badge(du.txt, du.cls)}</div>
        <strong class="clamp2">${a.title}</strong><span class="muted small">${a.subjects?.name} · ${a.classes?.name}${staff ? '' : ` · ${a.teacher?.full_name || ''}`}</span>
        <span class="small ${staff ? '' : 'muted'}">${staff ? html`${handed} remis${toGrade ? html` · <b class="gold">${toGrade} à corriger</b>` : ''} · pour le ${dDateTime(a.due_at)}` : `À rendre le ${dDateTime(a.due_at)}`}</span></a>`;
    })}</div>` : empty('clipboard-list', staff ? 'Aucun devoir' : tab === 'todo' ? 'Rien à rendre' : 'Rien ici', staff ? 'Créez un devoir, une interrogation ou un examen pour vos élèves.' : tab === 'todo' ? 'Vous êtes à jour dans vos devoirs.' : 'Aucun travail dans cette catégorie.'));
    ctx.el.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    ctx.el.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
  };
  mount(ctx.el, html`<div class="page">
    <div class="section-title"><h1>Devoirs et évaluations</h1>${staff ? html`<a class="btn primary small" href="#/devoirs/nouveau">${ic('plus')}Nouveau</a>` : ''}</div>
    ${staff ? '' : html`<div class="tabs" role="tablist">${[['todo', 'À faire'], ['done', 'Rendus'], ['graded', 'Corrigés']].map(([k, l]) => html`<button class="tab" role="tab" data-tab="${k}">${l}</button>`)}</div>`}
    <div class="chips"><button class="chip" data-kind="" aria-pressed="true">Tout</button>${Object.entries(KINDS).map(([k, l]) => html`<button class="chip" data-kind="${k}" aria-pressed="false">${l}s</button>`)}</div>
    <div id="rows"></div></div>`);
  draw();
  ctx.el.addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); } const k = e.target.closest('[data-kind]'); if (k) { kind = k.dataset.kind; draw(); } });
}

export async function detail(ctx) {
  top({ title: 'Devoir', back: '/devoirs' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  const id = ctx.params.id; const me = S.user.id;
  const a = await D.q(`assign:${id}`, () => db.from('assignments').select(SEL).eq('id', id).maybeSingle());
  if (!ctx.alive()) return;
  if (!a) return mount(ctx.el, html`<div class="page narrow">${empty('clipboard-list', 'Devoir introuvable', 'Il n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/devoirs">Retour</a>`)}</div>`);
  const canEdit = role() === 'school_admin' || (role() === 'teacher' && a.teacher_id === me);
  top({ title: KINDS[a.kind], back: '/devoirs' });
  const du = dueIn(a.due_at);
  const headHtml = html`<section class="card col">
    <div class="row between wrap"><div class="row"><span class="badge gold">${a.subjects?.name}</span><span class="badge">${a.classes?.name}</span></div>${!a.published ? badge('Brouillon', 'warn') : ''}</div>
    <h1>${a.title}</h1>
    <p class="muted small">${a.teacher?.full_name || ''} · à rendre le <b>${dDateTime(a.due_at)}</b> ${role() === 'student' ? html`<span class="badge ${du.cls}">${du.txt}</span>` : ''} · sur ${nf(a.max_score)}</p>
    ${a.instructions ? html`<div class="lesson-body">${rich(a.instructions)}</div>` : ''}
    ${a.attachment_path ? html`<button class="btn small" id="att">${ic('download')}${a.attachment_name || 'Énoncé joint'}</button>` : ''}
    ${canEdit ? html`<div class="row wrap"><a class="btn small" href="#/devoirs/${id}/modifier">${ic('pencil')}Modifier</a><button class="btn small outline-danger" id="del">${ic('trash-2')}Supprimer</button></div>` : ''}</section>`;
  mount(ctx.el, html`<div class="page narrow">${headHtml}<section id="work" class="col">${skeleton(2)}</section></div>`);
  ctx.el.querySelector('#att')?.addEventListener('click', (e) => busy(e.currentTarget, () => F.openFile(a.attachment_path, a.attachment_name || 'enonce').catch((err) => toast(friendly(err), 'bad'))));
  ctx.el.querySelector('#del')?.addEventListener('click', async () => {
    if (!(await confirmBox({ title: 'Supprimer ce travail ?', text: 'Les copies remises seront aussi supprimées. Action définitive.', ok: 'Supprimer', danger: true }))) return;
    const { error } = await db.from('assignments').delete().eq('id', id); if (error) return toast(friendly(error), 'bad');
    F.remove(a.attachment_path); toast('Supprimé.', 'ok'); go('/devoirs');
  });
  if (role() === 'student') await studentWork(ctx, a); else if (canEdit || role() === 'teacher') await teacherWork(ctx, a);
}

async function studentWork(ctx, a) {
  const host = ctx.el.querySelector('#work'); const me = S.user.id;
  const draw = async () => {
    if (!ctx.alive()) return;
    let s = null; try { s = await D.q(`mysub:${a.id}`, () => db.from('submissions').select('*').eq('assignment_id', a.id).eq('student_id', me).maybeSingle()); } catch (e) { return mount(host, empty('wifi-off', 'Remise indisponible', friendly(e))); }
    const pend = (await local.pending((it) => it.type === 'submission' && it.payload.assignment_id === a.id))[0];
    if (s?.graded_at) {
      return mount(host, html`<section class="card col"><div class="row between"><h3>Résultat</h3><span class="bignum gold" style="font-size:1.6rem">${s.score !== null ? grade(s.score, a.max_score) : 'Corrigé'}</span></div>
        ${s.feedback ? html`<div><h4>Remarque du professeur</h4><p class="pre">${s.feedback}</p></div>` : ''}
        ${s.correction_path ? html`<button class="btn small" id="corr">${ic('download')}${s.correction_name || 'Voir la correction'}</button>` : ''}
        <p class="muted small">Votre travail remis${s.submitted_at ? ` le ${dDateTime(s.submitted_at)}` : ''} ne peut plus être modifié.</p></section>`);
    }
    const draftKey = `draft:sub:${a.id}`; const saved = await local.loadDraft(draftKey);
    mount(host, html`<section class="card col"><h3>${s?.submitted_at ? 'Votre travail est rendu' : 'Rendre mon travail'}</h3>
      ${s?.submitted_at ? html`<div class="banner info">${ic('check-check')}Remis le ${dDateTime(s.submitted_at)}${new Date(s.submitted_at) > new Date(a.due_at) ? ' (en retard)' : ''}. Vous pouvez encore le modifier tant qu’il n’est pas corrigé.</div>` : ''}
      ${pend ? html`<div class="banner">${ic('clock')}${pend.state === 'failed' ? 'L’envoi a échoué. Appuyez sur « Réessayer ».' : 'En attente d’envoi : votre travail partira dès que la connexion revient.'}${pend.state === 'failed' ? html`<button class="btn small" id="retry">Réessayer</button>` : ''}</div>` : ''}
      ${new Date(a.due_at) < new Date() && !s?.submitted_at ? html`<div class="banner">${ic('timer')}La date limite est dépassée : votre travail sera marqué en retard.</div>` : ''}
      <form class="form" id="f" novalidate><div class="field"><label for="b">Votre réponse</label><textarea class="input" id="b" name="body" rows="7" maxlength="20000" placeholder="Écrivez votre réponse ici…">${saved ?? s?.body ?? ''}</textarea></div>
        <div class="field"><span class="label">Photo ou fichier ${s?.file_name ? html`(actuel : ${s.file_name})` : ''}</span><div class="row wrap"><label class="btn small" style="cursor:pointer">${ic('camera')}Photo<input type="file" id="cam" accept="image/*" capture="environment" hidden></label><label class="btn small" style="cursor:pointer">${ic('paperclip')}Fichier<input type="file" id="fl" accept="image/*,application/pdf,.doc,.docx" hidden></label></div><div id="chosen" class="small muted"></div></div>
        <div class="row wrap"><button class="btn primary grow" type="submit">${ic('send')}${s?.submitted_at ? 'Mettre à jour' : 'Rendre le devoir'}</button><button class="btn" type="button" id="draft">Garder en brouillon</button></div></form></section>`);
    const f = host.querySelector('#f'); let file = null;
    const pick = (e) => { file = e.target.files[0] || null; host.querySelector('#chosen').textContent = file ? `${file.name} (${size(file.size)})` : ''; };
    host.querySelector('#cam').addEventListener('change', pick); host.querySelector('#fl').addEventListener('change', pick);
    host.querySelector('#retry')?.addEventListener('click', () => local.retryFailed());
    host.querySelector('#draft').addEventListener('click', async () => { await local.saveDraft(draftKey, f.elements.body.value); toast('Brouillon gardé sur cet appareil. Il n’est pas encore remis.', 'ok'); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(f); const body = f.elements.body.value.trim();
      if (!body && !file && !s?.file_path) return setFieldError(f, 'body', 'Écrivez une réponse ou joignez un fichier.');
      await busy(f.querySelector('[type=submit]'), async () => {
        try {
          const p = file ? await F.prepare(file) : null;
          await local.queue('submission', `sub:${a.id}`, { school_id: schoolId(), assignment_id: a.id, student_id: me, body, file: p, file_name: p?.name });
          local.dropDraft(draftKey); toast('Envoi en cours…'); draw();
        } catch (err) { toast(friendly(err), 'bad'); }
      });
    });
  };
  await draw();
  host.addEventListener('click', (e) => { if (e.target.closest('#corr')) D.q(`mysub:${a.id}`, () => db.from('submissions').select('*').eq('assignment_id', a.id).eq('student_id', S.user.id).maybeSingle()).then((s) => F.openFile(s.correction_path, s.correction_name || 'correction')).catch((err) => toast(friendly(err), 'bad')); });
  let was = true;
  ctx.onLeave(local.onOutbox(async () => { const p = (await local.pending((it) => it.type === 'submission' && it.payload.assignment_id === a.id)).length; if (was && !p) { await local.forget(`${schoolId()}:${S.user.id}:mysub:${a.id}`); toast('Votre travail a bien été remis.', 'ok'); } was = !!p; if (ctx.alive()) draw(); }));
  was = !!(await local.pending((it) => it.type === 'submission' && it.payload.assignment_id === a.id)).length;
}

async function teacherWork(ctx, a) {
  const host = ctx.el.querySelector('#work');
  const load = async () => {
    const [students, subs] = await Promise.all([D.classStudents(a.class_id), db.from('submissions').select('*').eq('assignment_id', a.id).then(({ data, error }) => { if (error) throw error; return data; })]);
    return { students, subs };
  };
  const draw = async () => {
    let d; try { d = await load(); } catch (e) { return mount(host, empty('wifi-off', 'Copies indisponibles', friendly(e))); }
    if (!ctx.alive()) return;
    const by = new Map(d.subs.map((s) => [s.student_id, s]));
    const rows = d.students.map((x) => ({ ...x, s: by.get(x.student_id) })).sort((p, q) => (p.profiles?.full_name || '').localeCompare(q.profiles?.full_name || ''));
    const handed = rows.filter((r) => r.s?.submitted_at).length; const graded = rows.filter((r) => r.s?.graded_at).length;
    const scores = rows.filter((r) => r.s?.score !== null && r.s?.score !== undefined).map((r) => +r.s.score);
    mount(host, html`<section class="card col"><div class="grid c3"><div class="stat"><b>${handed}/${rows.length}</b><span>remis</span></div><div class="stat"><b>${graded}</b><span>corrigés</span></div><div class="stat"><b>${scores.length ? nf(scores.reduce((x, y) => x + y, 0) / scores.length, 1) : '–'}</b><span>moyenne /${nf(a.max_score)}</span></div></div>
      ${rows.length ? html`<div class="list">${rows.map((r) => html`<button class="item" data-st="${r.student_id}" style="background:none;border:0;width:100%;text-align:left;color:inherit">${avatar(r.profiles, 's')}<span class="grow"><strong>${r.profiles?.full_name || 'Élève'}</strong><span>${r.s?.submitted_at ? `Remis le ${dDateTime(r.s.submitted_at)}${new Date(r.s.submitted_at) > new Date(a.due_at) ? ' · en retard' : ''}` : 'Pas encore remis'}</span></span>${r.s?.graded_at ? badge(r.s.score !== null ? grade(r.s.score, a.max_score) : 'Corrigé', 'ok') : r.s?.submitted_at ? badge('À corriger', 'warn') : badge('—')}</button>`)}</div>` : html`<p class="muted">Aucun élève n’est encore inscrit dans cette classe.</p>`}</section>`);
    host.onclick = (e) => { const b = e.target.closest('[data-st]'); if (b) gradeSheet(a, rows.find((r) => r.student_id === b.dataset.st), draw); };
  };
  await draw();
  ctx.onLeave(live('submissions', `assignment_id=eq.${a.id}`, () => draw(), { poll: 20000 }));
}

function gradeSheet(a, r, done) {
  const s = r.s; const name = r.profiles?.full_name || 'Élève';
  const sh = sheet(html`<h2>${name}</h2>
    ${s?.submitted_at ? html`${s.body ? html`<div class="card flat"><p class="pre">${s.body}</p></div>` : ''}${s.file_path ? html`<button class="btn small" id="open">${ic('download')}${s.file_name || 'Fichier remis'}</button>` : ''}` : html`<p class="muted">Cet élève n’a rien remis.</p>`}
    <form class="form" id="g" novalidate>
      <div class="field"><label for="sc">Note sur ${nf(a.max_score)}</label><input class="input" id="sc" name="score" type="number" inputmode="decimal" min="0" max="${a.max_score}" step="0.25" value="${s?.score ?? ''}"></div>
      <div class="field"><label for="fb">Remarque</label><textarea class="input" id="fb" name="feedback" rows="3" maxlength="6000">${s?.feedback || ''}</textarea></div>
      <div class="field"><span class="label">Correction jointe (facultatif) ${s?.correction_name ? html`— actuelle : ${s.correction_name}` : ''}</span><label class="filebox">${ic('upload')}<span id="cn">Choisir un fichier</span><input type="file" name="corr" accept="image/*,application/pdf,.doc,.docx"></label></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`);
  sh.el.querySelector('#open')?.addEventListener('click', (e) => busy(e.currentTarget, () => F.openFile(s.file_path, s.file_name || 'copie').catch((err) => toast(friendly(err), 'bad'))));
  const f = sh.el.querySelector('#g');
  f.elements.corr.addEventListener('change', () => { sh.el.querySelector('#cn').textContent = f.elements.corr.files[0]?.name || 'Choisir un fichier'; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    const score = d.score === '' ? null : Number(d.score);
    if (score !== null && (isNaN(score) || score < 0 || score > Number(a.max_score))) return setFieldError(f, 'score', `La note doit être comprise entre 0 et ${nf(a.max_score)}.`);
    await busy(f.querySelector('[type=submit]'), async () => {
      let path = s?.correction_path || null; let cname = s?.correction_name || null; let fresh = null;
      try {
        if (d.corr) { const file = await F.prepare(d.corr); fresh = F.pathFor(schoolId(), 'corrections', a.id, S.user.id, file.name); await F.upload(fresh, file); path = fresh; cname = file.name; }
        const { error } = await db.from('submissions').upsert({ school_id: schoolId(), assignment_id: a.id, student_id: r.student_id, score, feedback: d.feedback || '', correction_path: path, correction_name: cname }, { onConflict: 'assignment_id,student_id' });
        if (error) throw error;
        toast('Correction enregistrée.', 'ok'); sh.close(); done();
      } catch (err) { if (fresh) F.remove(fresh); toast(friendly(err), 'bad'); }
    });
  });
}
