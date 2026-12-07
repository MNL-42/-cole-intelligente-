// Catalogue des cours et page d'un cours.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { banner } from '../images.js';
import { html, ic, mount, progress, empty, subjectIcon, skeleton, badge, toast, confirmBox, debounce, rich, raw, nf } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';

const COURSE = 'id, title, description, objectives, published, class_id, subject_id, teacher_id, created_at, subjects(name,color), classes(name), profiles!courses_teacher_profile(full_name, avatar_path), lessons(id)';

export async function list(ctx) {
  top({ title: 'Cours' });
  const staff = role() !== 'student';
  mount(ctx.el, html`<div class="page">${skeleton(5)}</div>`);
  const classes = await D.myClasses();
  const ids = classes.map((c) => c.id);
  const courses = ids.length || role() === 'school_admin'
    ? await D.q('courses', () => { let b = db.from('courses').select(COURSE).eq('school_id', schoolId()).order('created_at', { ascending: false }); if (role() === 'student') b = b.in('class_id', ids).eq('published', true); else if (role() === 'teacher') b = b.eq('teacher_id', S.user.id); return b; })
    : [];
  if (!ctx.alive()) return;
  let cls = classes.length > 1 ? 'all' : classes[0]?.id || 'all'; let term = '';
  const draw = () => {
    const rows = courses.filter((c) => (cls === 'all' || c.class_id === cls) && (!term || `${c.title} ${c.subjects?.name}`.toLowerCase().includes(term)));
    const bySubject = new Map();
    rows.forEach((c) => { const k = c.subjects?.name || 'Autres'; if (!bySubject.has(k)) bySubject.set(k, []); bySubject.get(k).push(c); });
    mount(ctx.el.querySelector('#list'), rows.length ? html`<div class="col">${[...bySubject.entries()].map(([name, cs]) => { const [i, col] = subjectIcon(name); return html`
      <div class="card"><div class="row" style="margin-bottom:0.375rem"><span class="icobox ${col}">${ic(i)}</span><h3 class="grow">${name}</h3><span class="muted small">${cs.length} cours</span></div>
      <div class="list">${cs.map((c) => html`<a class="item" href="#/cours/${c.id}"><span class="grow"><strong>${c.title}</strong><span>${c.classes?.name || ''} · ${(c.lessons || []).length} leçon${(c.lessons || []).length > 1 ? 's' : ''}${staff ? '' : ` · ${c.profiles?.full_name || ''}`}</span></span>${staff && !c.published ? badge('Brouillon', 'warn') : ''}${ic('chevron-right')}</a>`)}</div></div>`; })}</div>`
      : empty('book-open', staff ? 'Aucun cours pour l’instant' : 'Aucun cours disponible', staff ? 'Créez votre premier cours : vos élèves le verront dès sa publication.' : 'Vos professeurs n’ont pas encore publié de cours pour votre classe.', staff && role() === 'teacher' ? html`<a class="btn primary" href="#/cours/nouveau">${ic('plus')}Créer un cours</a>` : ''));
  };
  mount(ctx.el, html`<div class="page">
    ${banner('salle_classe')}
    <div class="section-title"><h1>Cours</h1>${staff ? html`<a class="btn primary small" href="#/cours/nouveau">${ic('plus')}Nouveau</a>` : ''}</div>
    <div class="input-icon">${ic('search')}<input class="input" id="s" type="search" placeholder="Rechercher un cours…" aria-label="Rechercher un cours"></div>
    ${classes.length > 1 ? html`<div class="chips" id="chips"><button class="chip" aria-pressed="true" data-c="all">Toutes</button>${classes.map((c) => html`<button class="chip" aria-pressed="false" data-c="${c.id}">${c.name}</button>`)}</div>` : ''}
    <div id="list"></div></div>`);
  draw();
  ctx.el.querySelector('#s').addEventListener('input', debounce((e) => { term = e.target.value.trim().toLowerCase(); draw(); }, 150));
  ctx.el.querySelector('#chips')?.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; cls = b.dataset.c; ctx.el.querySelectorAll('#chips .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); });
}

export async function detail(ctx) {
  top({ title: 'Cours', back: '/cours' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  const id = ctx.params.id;
  const [course, lessons, done] = await Promise.all([
    D.q(`course:${id}`, () => db.from('courses').select(COURSE).eq('id', id).maybeSingle()),
    D.q(`course-lessons:${id}`, () => db.from('lessons').select('id,title,chapter,position,objectives').eq('course_id', id).order('position').order('created_at')),
    role() === 'student' ? D.q('progress', () => db.from('lesson_progress').select('lesson_id').eq('student_id', S.user.id)) : [],
  ]);
  if (!ctx.alive()) return;
  if (!course) return mount(ctx.el, html`<div class="page narrow">${empty('book-open', 'Cours introuvable', 'Ce cours n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/cours">Retour aux cours</a>`)}</div>`);
  const doneSet = new Set(done.map((d) => d.lesson_id));
  const canEdit = role() === 'school_admin' || (role() === 'teacher' && course.teacher_id === S.user.id);
  const [i, col] = subjectIcon(course.subjects?.name);
  const chapters = new Map(); lessons.forEach((l) => { const k = l.chapter || 'Leçons'; if (!chapters.has(k)) chapters.set(k, []); chapters.get(k).push(l); });
  const pv = lessons.length ? Math.round((lessons.filter((l) => doneSet.has(l.id)).length / lessons.length) * 100) : 0;
  mount(ctx.el, html`<div class="page narrow">
    <section class="card col">
      <div class="row"><span class="icobox ${col}">${ic(i)}</span><div class="grow"><h1>${course.title}</h1><p class="muted">${course.subjects?.name} · ${course.classes?.name} · ${course.profiles?.full_name || ''}</p></div></div>
      ${canEdit && !course.published ? html`<div class="banner">${ic('eye-off')}Brouillon : vos élèves ne voient pas encore ce cours.</div>` : ''}
      ${course.description ? html`<p class="pre">${course.description}</p>` : ''}
      ${course.objectives ? html`<div><h4>Objectifs pédagogiques</h4><div class="lesson-body">${rich(course.objectives)}</div></div>` : ''}
      ${role() === 'student' && lessons.length ? html`<div>${progress(pv, 'gold')}<p class="small muted" style="margin-top:0.375rem">${pv}% terminé</p></div>` : ''}
      ${canEdit ? html`<div class="row wrap"><a class="btn small" href="#/cours/${id}/modifier">${ic('pencil')}Modifier</a><a class="btn small primary" href="#/lecon/nouvelle/${id}">${ic('plus')}Ajouter une leçon</a><button class="btn small outline-danger" id="del">${ic('trash-2')}Supprimer</button></div>` : ''}
    </section>
    ${lessons.length ? [...chapters.entries()].map(([name, ls]) => html`<section class="card"><h3>${name}</h3><div class="list">${ls.map((l) => html`<a class="item" href="#/lecon/${l.id}"><span class="icobox s ${doneSet.has(l.id) ? 'c-em' : 'c-bl'}">${ic(doneSet.has(l.id) ? 'check' : 'play')}</span><span class="grow"><strong>${l.title}</strong>${l.objectives ? html`<span class="clamp2">${l.objectives}</span>` : ''}</span>${ic('chevron-right')}</a>`)}</div></section>`) : empty('layers', 'Aucune leçon pour l’instant', canEdit ? 'Ajoutez la première leçon de ce cours.' : 'Le professeur n’a pas encore ajouté de leçon.')}
  </div>`);
  ctx.el.querySelector('#del')?.addEventListener('click', async () => {
    if (!(await confirmBox({ title: 'Supprimer ce cours ?', text: 'Ses leçons et la progression des élèves seront supprimées. Cette action est définitive.', ok: 'Supprimer', danger: true }))) return;
    const { error } = await db.from('courses').delete().eq('id', id);
    if (error) return toast(friendly(error), 'bad');
    toast('Cours supprimé.', 'ok'); go('/cours');
  });
}
export { nf, raw };
