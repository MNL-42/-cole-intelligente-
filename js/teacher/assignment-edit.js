// Création et modification d'un devoir, d'une interrogation ou d'un examen.
import { db } from '../supabase.js';
import { S, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, mount, toast, busy, formData, setFieldError, clearErrors, empty, skeleton, ic, uid, toInputDateTime } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';
import * as F from '../files.js';
import { KINDS } from '../shared/assignments.js';

export async function edit(ctx) {
  const id = ctx.params.id;
  top({ title: id ? 'Modifier le travail' : 'Nouveau travail', back: id ? `/devoirs/${id}` : '/devoirs' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const [pairs, cur] = await Promise.all([D.pairs(), id ? db.from('assignments').select('*').eq('id', id).maybeSingle().then((r) => r.data) : null]);
  if (!ctx.alive()) return;
  if (id && !cur) return mount(ctx.el, html`<div class="page narrow">${empty('clipboard-list', 'Introuvable', 'Ce travail n’existe pas ou ne vous est pas accessible.', html`<a class="btn" href="#/devoirs">Retour</a>`)}</div>`);
  if (!pairs.length) return mount(ctx.el, html`<div class="page narrow">${empty('users', 'Aucune classe attribuée', 'L’administration doit d’abord vous attribuer une classe et une matière.', html`<a class="btn" href="#/devoirs">Retour</a>`)}</div>`);
  const selected = cur ? pairs.find((p) => p.class_id === cur.class_id && p.subject_id === cur.subject_id && p.teacher_id === cur.teacher_id)?.id : '';
  const due = cur ? toInputDateTime(cur.due_at) : toInputDateTime(Date.now() + 7 * 864e5);
  mount(ctx.el, html`<div class="page narrow"><form class="card form" id="f" novalidate>
    <h1>${id ? 'Modifier' : 'Nouveau travail'}</h1>
    <div class="field"><label for="k">Type</label><select class="input" id="k" name="kind">${Object.entries(KINDS).map(([k, l]) => html`<option value="${k}" ${cur?.kind === k ? 'selected' : ''}>${l}</option>`)}</select></div>
    <div class="field"><label for="p">Classe et matière</label><select class="input" id="p" name="pair" ${id ? 'disabled' : ''}>${pairs.map((p) => html`<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${p.label}</option>`)}</select></div>
    <div class="field"><label for="t">Titre</label><input class="input" id="t" name="title" maxlength="140" value="${cur?.title || ''}" required></div>
    <div class="field"><label for="i">Consignes</label><textarea class="input" id="i" name="instructions" rows="6" maxlength="10000">${cur?.instructions || ''}</textarea></div>
    <div class="grid c2"><div class="field"><label for="d">À rendre avant le</label><input class="input" id="d" name="due" type="datetime-local" value="${due}" required></div>
      <div class="field"><label for="m">Note maximale</label><input class="input" id="m" name="max" type="number" min="1" max="1000" step="0.5" value="${cur?.max_score ?? 20}" required></div></div>
    <div class="field"><span class="label">Énoncé en fichier (facultatif) ${cur?.attachment_name ? html`— actuel : ${cur.attachment_name}` : ''}</span><label class="filebox">${ic('upload')}<span id="fn">Choisir un fichier</span><input type="file" name="file" accept="image/*,application/pdf,.doc,.docx"></label></div>
    <label class="row" style="gap:0.625rem"><input type="checkbox" name="published" ${cur?.published === false ? '' : 'checked'}> Visible par les élèves</label>
    <div class="row wrap" style="justify-content:flex-end"><a class="btn" href="#/devoirs${id ? `/${id}` : ''}">Annuler</a><button class="btn primary" type="submit">${id ? 'Enregistrer' : 'Créer'}</button></div></form></div>`);
  const f = ctx.el.querySelector('#f');
  f.elements.file.addEventListener('change', () => { ctx.el.querySelector('#fn').textContent = f.elements.file.files[0]?.name || 'Choisir un fichier'; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (!d.title) return setFieldError(f, 'title', 'Donnez un titre.');
    if (!d.due) return setFieldError(f, 'due', 'Indiquez la date limite.');
    const max = Number(d.max); if (!(max > 0)) return setFieldError(f, 'max', 'Indiquez une note maximale.');
    await busy(f.querySelector('[type=submit]'), async () => {
      let fresh = null;
      try {
        const newId = id || uid();
        const link = id ? null : pairs.find((p) => p.id === d.pair);
        let att = {};
        if (d.file) { const file = await F.prepare(d.file); fresh = F.pathFor(schoolId(), 'assignments', newId, S.user.id, file.name); await F.upload(fresh, file); att = { attachment_path: fresh, attachment_name: file.name }; }
        const row = { kind: d.kind, title: d.title, instructions: d.instructions, due_at: new Date(d.due).toISOString(), max_score: max, published: d.published, ...att };
        const { error } = id ? await db.from('assignments').update(row).eq('id', id)
          : await db.from('assignments').insert({ ...row, id: newId, school_id: schoolId(), class_id: link.class_id, subject_id: link.subject_id, teacher_id: link.teacher_id });
        if (error) throw error;
        if (fresh && cur?.attachment_path) F.remove(cur.attachment_path);
        toast(id ? 'Modifications enregistrées.' : 'Travail créé.', 'ok'); go(`/devoirs/${newId}`, { replace: true });
      } catch (err) { if (fresh) F.remove(fresh); toast(friendly(err), 'bad'); }
    });
  });
}
