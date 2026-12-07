// Page d'une leçon : vidéo, explications, résumé, documents, exercices et corrections.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, rich, bullets, empty, toast, badge, size, skeleton, raw, confirmBox } from '../ui.js';
import { friendly } from '../errors.js';
import { top, fullscreenToggle } from '../layout.js';
import { go, back } from '../router.js';
import * as F from '../files.js';

// Transforme une adresse de vidéo en lecteur intégré, uniquement pour des sources connues et en HTTPS.
function player(url) {
  if (!url) return '';
  let u; try { u = new URL(url); } catch { return ''; }
  if (u.protocol !== 'https:') return '';
  let m;
  if (u.hostname.endsWith('youtube.com') && (m = u.searchParams.get('v'))) return html`<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${m}" title="Vidéo de la leçon" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  if (u.hostname === 'youtu.be' && (m = u.pathname.slice(1))) return html`<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${m}" title="Vidéo de la leçon" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  if (u.hostname.endsWith('vimeo.com') && (m = u.pathname.match(/\/(\d+)/))) return html`<div class="video"><iframe src="https://player.vimeo.com/video/${m[1]}" title="Vidéo de la leçon" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
  if (/\.(mp4|webm|ogg)$/i.test(u.pathname)) return html`<div class="video"><video controls preload="metadata" playsinline src="${u.href}"></video></div>`;
  return html`<a class="btn block" href="${u.href}" target="_blank" rel="noopener noreferrer">${ic('video')}Ouvrir la vidéo</a>`;
}

export async function view(ctx) {
  top({ title: 'Leçon', back: true });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  const id = ctx.params.id;
  const lesson = await D.q(`lesson:${id}`, () => db.from('lessons').select('*, courses(id,title,teacher_id,subjects(name,color),classes(name))').eq('id', id).maybeSingle());
  if (!ctx.alive()) return;
  if (!lesson) return mount(ctx.el, html`<div class="page narrow">${empty('book-open', 'Leçon introuvable', 'Cette leçon n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/cours">Retour aux cours</a>`)}</div>`);
  const [siblings, res, prog] = await Promise.all([
    D.q(`course-lessons:${lesson.course_id}`, () => db.from('lessons').select('id,title,position').eq('course_id', lesson.course_id).order('position').order('created_at')),
    D.q(`lesson-res:${id}`, () => db.from('resources').select('id,title,category,file_path,file_name,mime,size,external_url').eq('lesson_id', id).order('created_at')),
    role() === 'student' ? D.q('progress', () => db.from('lesson_progress').select('lesson_id').eq('student_id', S.user.id)) : [],
  ]);
  if (!ctx.alive()) return;
  const idx = siblings.findIndex((l) => l.id === id); const prev = siblings[idx - 1]; const next = siblings[idx + 1];
  let done = prog.some((p) => p.lesson_id === id);
  const c = lesson.courses; const canEdit = role() === 'school_admin' || (role() === 'teacher' && c?.teacher_id === S.user.id);
  const tabs = [['lecon', 'Leçon', !!lesson.content], ['resume', 'Résumé', !!(lesson.summary || lesson.key_points)], ['docs', 'Documents', res.length > 0], ['exos', 'Exercices', !!(lesson.exercises || lesson.corrections)]];
  const avail = tabs.filter((t) => t[2]); let cur = (avail[0] || tabs[0])[0];
  top({ title: c?.title || 'Leçon', back: `/cours/${lesson.course_id}`, right: html`<button class="btn ghost icon" id="proj" aria-label="Mode projection">${ic('presentation')}</button>` });
  const draw = () => {
    const body = { lecon: html`<div class="lesson-body">${rich(lesson.content)}</div>`,
      resume: html`<div class="col">${lesson.summary ? html`<div class="lesson-body">${rich(lesson.summary)}</div>` : ''}${lesson.key_points ? html`<div class="card flat"><h3>À retenir</h3><div class="lesson-body" style="margin-top:0.5rem">${bullets(lesson.key_points)}</div></div>` : ''}</div>`,
      docs: html`<div class="list">${res.map((r) => html`<button class="item" data-doc="${r.id}" style="background:none;border:0;width:100%;text-align:left;color:inherit"><span class="icobox s c-bl">${ic('file-text')}</span><span class="grow"><strong>${r.title}</strong><span>${r.file_name || r.external_url || ''} ${r.size ? `· ${size(r.size)}` : ''}</span></span>${ic('external-link')}</button>`)}</div>`,
      exos: html`<div class="col">${lesson.exercises ? html`<div class="lesson-body">${rich(lesson.exercises)}</div>` : ''}${lesson.corrections ? html`<details class="card flat"><summary style="cursor:pointer;font-weight:700">${ic('circle-check')} Voir la correction</summary><div class="lesson-body" style="margin-top:0.625rem">${rich(lesson.corrections)}</div></details>` : ''}</div>` };
    mount(ctx.el.querySelector('#body'), body[cur]);
    ctx.el.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.t === cur)));
  };
  mount(ctx.el, html`<div class="page narrow">
    <div class="proj-bar"><button class="btn" id="unproj">${ic('minimize')}Quitter la projection</button></div>
    <section class="col">
      <div class="row wrap proj-hide"><span class="badge gold">${c?.subjects?.name}</span><span class="badge">${c?.classes?.name}</span>${lesson.chapter ? html`<span class="badge">${lesson.chapter}</span>` : ''}${done ? badge('Terminée', 'ok') : ''}</div>
      <h1>${lesson.title}</h1>
      ${player(lesson.video_url)}
      ${lesson.objectives ? html`<div class="card flat"><h4>Objectifs</h4><div class="lesson-body">${rich(lesson.objectives)}</div></div>` : ''}
    </section>
    ${avail.length ? html`<div class="tabs proj-hide" role="tablist">${tabs.map(([k, l, ok]) => ok ? html`<button class="tab" role="tab" data-t="${k}" aria-selected="${k === cur}">${l}${k === 'docs' ? html`<span class="badge">${res.length}</span>` : ''}</button>` : '')}</div>` : html`<div class="empty"><p>Le contenu de cette leçon sera bientôt disponible.</p></div>`}
    <section class="card" id="body"></section>
    <div class="row wrap proj-hide" style="justify-content:space-between">
      ${prev ? html`<a class="btn" href="#/lecon/${prev.id}">${ic('arrow-left')}Précédente</a>` : html`<span></span>`}
      ${role() === 'student' ? html`<button class="btn ${done ? '' : 'primary'}" id="done">${ic(done ? 'rotate-ccw' : 'check')}${done ? 'Marquer non terminée' : 'Marquer comme terminée'}</button>` : ''}
      ${next ? html`<a class="btn" href="#/lecon/${next.id}">Suivante${ic('chevron-right')}</a>` : html`<span></span>`}
    </div>
    ${canEdit ? html`<div class="row wrap proj-hide"><a class="btn small" href="#/lecon/${id}/modifier">${ic('pencil')}Modifier la leçon</a><button class="btn small outline-danger" id="del">${ic('trash-2')}Supprimer</button></div>` : ''}
  </div>`);
  draw();
  ctx.el.querySelector('.tabs')?.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { cur = b.dataset.t; draw(); } });
  ctx.el.querySelector('#proj')?.addEventListener('click', fullscreenToggle);
  document.querySelector('#proj')?.addEventListener('click', fullscreenToggle);
  ctx.el.querySelector('#unproj')?.addEventListener('click', fullscreenToggle);
  ctx.onLeave(() => { document.body.classList.remove('projection'); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); });
  ctx.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-doc]'); if (!b) return;
    const r = res.find((x) => x.id === b.dataset.doc);
    if (r.external_url && !r.file_path) return window.open(r.external_url, '_blank', 'noopener');
    go(`/lire/${r.id}`);
  });
  ctx.el.querySelector('#done')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.classList.add('busy');
    try {
      if (!done) { const { error } = await db.from('lesson_progress').insert({ student_id: S.user.id, lesson_id: id, school_id: schoolId() }); if (error && error.code !== '23505') throw error; }
      else { const { error } = await db.from('lesson_progress').delete().eq('student_id', S.user.id).eq('lesson_id', id); if (error) throw error; }
      done = !done; toast(done ? 'Leçon terminée. Bravo !' : 'Leçon remise à faire.', 'ok');
      await D.q('progress', () => db.from('lesson_progress').select('lesson_id').eq('student_id', S.user.id));
      if (done && next) go(`/lecon/${next.id}`); else view(ctx);
    } catch (err) { toast(friendly(err), 'bad'); btn.classList.remove('busy'); }
  });
  ctx.el.querySelector('#del')?.addEventListener('click', async () => {
    if (!(await confirmBox({ title: 'Supprimer cette leçon ?', text: 'Cette action est définitive.', ok: 'Supprimer', danger: true }))) return;
    const { error } = await db.from('lessons').delete().eq('id', id); if (error) return toast(friendly(error), 'bad');
    toast('Leçon supprimée.', 'ok'); go(`/cours/${lesson.course_id}`);
  });
}
export { F, back, raw };
