// Création et modification des cours et des leçons (professeur, administration).
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, busy, formData, toast, setFieldError, clearErrors, raw, size, skeleton, empty } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';
import * as F from '../files.js';

// Couples classe + matière que l'utilisateur peut enseigner.
async function pairs() {
  if (role() === 'teacher') return (await D.teacherLinks(S.user.id)).map((l) => ({ class_id: l.class_id, subject_id: l.subject_id, label: `${l.classes?.name} — ${l.subjects?.name}`, teacher_id: S.user.id }));
  const [cl, su, links] = await Promise.all([D.classes(), D.subjects(), D.teacherLinks()]);
  const out = [];
  for (const l of links) out.push({ class_id: l.class_id, subject_id: l.subject_id, label: `${l.classes?.name} — ${l.subjects?.name} (${l.profiles?.full_name || 'professeur'})`, teacher_id: l.teacher_id });
  return out.length ? out : cl.flatMap((c) => su.map((s) => ({ class_id: c.id, subject_id: s.id, label: `${c.name} — ${s.name}`, teacher_id: S.user.id })));
}

export async function editCourse(ctx) {
  const id = ctx.params.id;
  top({ title: id ? 'Modifier le cours' : 'Nouveau cours', back: id ? `/cours/${id}` : '/cours' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const [opts, course] = await Promise.all([pairs(), id ? db.from('courses').select('*').eq('id', id).maybeSingle().then((r) => r.data) : null]);
  if (!ctx.alive()) return;
  if (!opts.length) return mount(ctx.el, html`<div class="page narrow">${empty('users', 'Aucune classe attribuée', role() === 'teacher' ? 'L’administration doit d’abord vous attribuer une classe et une matière pour que vous puissiez créer un cours.' : 'Créez des classes et des matières, puis attribuez-les à vos professeurs.', html`<a class="btn primary" href="#/accueil">Retour</a>`)}</div>`);
  const curVal = course ? `${course.class_id}|${course.subject_id}|${course.teacher_id}` : '';
  mount(ctx.el, html`<div class="page narrow"><h1>${id ? 'Modifier le cours' : 'Nouveau cours'}</h1>
    <form class="card form" id="f" novalidate>
      <div class="field"><label for="p">Classe et matière</label><select class="input" id="p" name="pair" required ${id ? raw('disabled') : ''}>${id ? '' : html`<option value="">Choisir…</option>`}${opts.map((o) => html`<option value="${o.class_id}|${o.subject_id}|${o.teacher_id}" ${`${o.class_id}|${o.subject_id}|${o.teacher_id}` === curVal ? raw('selected') : ''}>${o.label}</option>`)}</select></div>
      <div class="field"><label for="t">Titre du cours</label><input class="input" id="t" name="title" maxlength="140" required value="${course?.title || ''}" placeholder="Ex. Les équations du premier degré"></div>
      <div class="field"><label for="d">Description</label><textarea class="input" id="d" name="description" maxlength="2000" placeholder="De quoi parle ce cours ?">${course?.description || ''}</textarea></div>
      <div class="field"><label for="o">Objectifs pédagogiques</label><textarea class="input" id="o" name="objectives" maxlength="4000" placeholder="Une idée par ligne, commencez par « - »">${course?.objectives || ''}</textarea><span class="hint">Astuce : une ligne commençant par « - » devient une liste.</span></div>
      <label class="check"><input type="checkbox" name="published" ${course?.published ? raw('checked') : ''}><span><b>Publier le cours</b><br><span class="muted small">Les élèves de la classe le voient dès la publication. Décochez pour le garder en brouillon.</span></span></label>
      <button class="btn primary" type="submit">Enregistrer</button>
    </form></div>`);
  const f = ctx.el.querySelector('#f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (!id && !d.pair) return setFieldError(f, 'pair', 'Choisissez la classe et la matière.');
    if (!d.title) return setFieldError(f, 'title', 'Donnez un titre au cours.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try {
        if (id) {
          const { error } = await db.from('courses').update({ title: d.title, description: d.description, objectives: d.objectives, published: d.published }).eq('id', id); if (error) throw error;
          toast('Cours enregistré.', 'ok'); go(`/cours/${id}`);
        } else {
          const [class_id, subject_id, teacher_id] = d.pair.split('|');
          const { data, error } = await db.from('courses').insert({ school_id: schoolId(), class_id, subject_id, teacher_id, title: d.title, description: d.description, objectives: d.objectives, published: d.published }).select('id').single(); if (error) throw error;
          toast('Cours créé. Ajoutez maintenant ses leçons.', 'ok'); go(`/cours/${data.id}`);
        }
      } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}

export async function editLesson(ctx) {
  const id = ctx.params.id; let courseId = ctx.params.course;
  top({ title: id ? 'Modifier la leçon' : 'Nouvelle leçon', back: true });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const lesson = id ? (await db.from('lessons').select('*').eq('id', id).maybeSingle()).data : null;
  if (id && !lesson) return mount(ctx.el, html`<div class="page narrow">${empty('book-open', 'Leçon introuvable')}</div>`);
  courseId = lesson?.course_id || courseId;
  const [course, siblings, res] = await Promise.all([
    db.from('courses').select('id,title').eq('id', courseId).maybeSingle().then((r) => r.data),
    db.from('lessons').select('id').eq('course_id', courseId).then((r) => r.data || []),
    id ? db.from('resources').select('id,title,file_path,file_name,size').eq('lesson_id', id).then((r) => r.data || []) : [],
  ]);
  if (!ctx.alive()) return;
  top({ title: id ? 'Modifier la leçon' : 'Nouvelle leçon', back: `/cours/${courseId}` });
  let files = [...res]; const pendingFiles = [];
  const fl = () => html`${files.map((r) => html`<div class="preview">${ic('file-text')}<span class="grow ellipsis">${r.title}</span><span class="muted small">${size(r.size)}</span><button type="button" class="btn small icon" data-rm="${r.id}" aria-label="Retirer">${ic('trash-2')}</button></div>`)}${pendingFiles.map((f, i) => html`<div class="preview">${ic('file-up')}<span class="grow ellipsis">${f.name}</span><span class="badge warn">À envoyer</span><button type="button" class="btn small icon" data-rmp="${i}" aria-label="Retirer">${ic('x')}</button></div>`)}`;
  mount(ctx.el, html`<div class="page narrow"><div><p class="muted small">${course?.title}</p><h1>${id ? 'Modifier la leçon' : 'Nouvelle leçon'}</h1></div>
    <form class="card form" id="f" novalidate>
      <div class="field"><label for="t">Titre de la leçon</label><input class="input" id="t" name="title" maxlength="140" required value="${lesson?.title || ''}"></div>
      <div class="grid c2"><div class="field"><label for="c">Chapitre</label><input class="input" id="c" name="chapter" maxlength="140" value="${lesson?.chapter || ''}" placeholder="Ex. Chapitre 1"></div>
        <div class="field"><label for="n">Ordre</label><input class="input" id="n" name="position" type="number" min="1" max="999" value="${lesson?.position || siblings.length + 1}"></div></div>
      <div class="field"><label for="o">Objectifs</label><textarea class="input" id="o" name="objectives" maxlength="4000">${lesson?.objectives || ''}</textarea></div>
      <div class="field"><label for="ct">Explications détaillées</label><textarea class="input" id="ct" name="content" maxlength="60000" style="min-height:13.75rem">${lesson?.content || ''}</textarea><span class="hint">Mise en forme : « ## Titre » pour un intertitre, « - » pour une liste, « **mot** » pour du gras.</span></div>
      <div class="field"><label for="s">Résumé</label><textarea class="input" id="s" name="summary" maxlength="6000">${lesson?.summary || ''}</textarea></div>
      <div class="field"><label for="k">Points essentiels à retenir</label><textarea class="input" id="k" name="key_points" maxlength="6000" placeholder="Un point par ligne">${lesson?.key_points || ''}</textarea></div>
      <div class="field"><label for="e">Exercices</label><textarea class="input" id="e" name="exercises" maxlength="20000">${lesson?.exercises || ''}</textarea></div>
      <div class="field"><label for="cr">Corrections</label><textarea class="input" id="cr" name="corrections" maxlength="20000">${lesson?.corrections || ''}</textarea></div>
      <div class="field"><label for="v">Vidéo (adresse https)</label><input class="input" id="v" name="video_url" type="url" inputmode="url" value="${lesson?.video_url || ''}" placeholder="https://www.youtube.com/watch?v=…"><span class="hint">YouTube, Vimeo ou un fichier vidéo .mp4.</span></div>
      <div class="field"><span class="label">Documents joints (PDF, images, Word…)</span><div id="fl" class="col">${fl()}</div>
        <label class="filebox">${ic('upload')}<span>Ajouter un document</span><input id="up" type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,image/*"></label></div>
      <button class="btn primary" type="submit">Enregistrer la leçon</button>
    </form></div>`);
  const f = ctx.el.querySelector('#f');
  const redraw = () => mount(ctx.el.querySelector('#fl'), fl());
  ctx.el.querySelector('#up').addEventListener('change', (e) => { pendingFiles.push(...e.target.files); e.target.value = ''; redraw(); });
  ctx.el.querySelector('#fl').addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-rm]'); const rp = e.target.closest('[data-rmp]');
    if (rp) { pendingFiles.splice(+rp.dataset.rmp, 1); redraw(); }
    if (rm) { const r = files.find((x) => x.id === rm.dataset.rm); const { error } = await db.from('resources').delete().eq('id', r.id); if (error) return toast(friendly(error), 'bad'); F.remove(r.file_path); files = files.filter((x) => x.id !== r.id); redraw(); }
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (!d.title) return setFieldError(f, 'title', 'Donnez un titre à la leçon.');
    if (d.video_url && !/^https:\/\//i.test(d.video_url)) return setFieldError(f, 'video_url', 'L’adresse doit commencer par https://');
    await busy(f.querySelector('[type=submit]'), async () => {
      try {
        const row = { title: d.title, chapter: d.chapter, position: Math.max(1, parseInt(d.position, 10) || 1), objectives: d.objectives, content: d.content, summary: d.summary, key_points: d.key_points, exercises: d.exercises, corrections: d.corrections, video_url: d.video_url };
        let lid = id;
        if (id) { const { error } = await db.from('lessons').update(row).eq('id', id); if (error) throw error; }
        else { const { data, error } = await db.from('lessons').insert({ ...row, school_id: schoolId(), course_id: courseId }).select('id').single(); if (error) throw error; lid = data.id; }
        const { data: cls } = await db.from('courses').select('class_id, subject_id').eq('id', courseId).maybeSingle();
        for (const file of pendingFiles) {
          const small = await F.prepare(file);
          const path = F.pathFor(schoolId(), 'resources', 'lib', S.user.id, small.name);
          await F.upload(path, small);
          const { error } = await db.from('resources').insert({ school_id: schoolId(), owner_id: S.user.id, title: file.name.replace(/\.[^.]+$/, ''), category: 'pedagogique', subject_id: cls?.subject_id, class_id: cls?.class_id, lesson_id: lid, visibility: 'class', file_path: path, file_name: small.name, mime: small.type, size: small.size });
          if (error) { F.remove(path); throw error; }
        }
        toast('Leçon enregistrée.', 'ok'); go(`/lecon/${lid}`);
      } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}
