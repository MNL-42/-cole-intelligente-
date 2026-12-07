// Structure de l'école : classes, matières, emploi du temps.
import { db } from '../supabase.js';
import { S, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, empty, skeleton, avatar, badge, toast, busy, formData, setFieldError, clearErrors, sheet, confirmBox, nf } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { forget } from '../offline.js';
import { DAYS } from '../shared/timetable.js';

const bust = (...k) => Promise.all(k.map((x) => forget(`${schoolId()}:${S.user.id}:${x}`)));
const LEVELS = ['Primaire', 'Secondaire', 'Université'];

export async function classes(ctx) {
  top({ title: 'Classes', back: '/gestion' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const load = async () => { const { data, error } = await db.from('classes').select('*, class_members(count)').eq('school_id', schoolId()).order('name'); if (error) throw error; return data; };
  let rows; try { rows = await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('graduation-cap', 'Classes indisponibles', friendly(e))}</div>`); }
  if (!ctx.alive()) return;
  const draw = () => mount(ctx.el.querySelector('#rows'), rows.length ? html`<div class="grid auto">${rows.map((c) => html`<a class="card link col" href="#/gestion/classes/${c.id}" style="gap:0.375rem"><div class="row between"><strong>${c.name}</strong>${badge(c.level)}</div><span class="muted small">${c.section || 'Sans section'}${c.year ? ` · ${c.year}` : ''}</span><span class="small">${ic('users')} ${c.class_members?.[0]?.count ?? 0} élève${(c.class_members?.[0]?.count ?? 0) > 1 ? 's' : ''}</span></a>`)}</div>` : empty('graduation-cap', 'Aucune classe', 'Créez les classes de votre école (ex. : 6e A, 3e Scientifique, L1 Droit).'));
  mount(ctx.el, html`<div class="page narrow"><div class="section-title"><h1>Classes</h1><button class="btn primary small" id="new">${ic('plus')}Nouvelle</button></div><div id="rows"></div></div>`);
  draw();
  ctx.el.querySelector('#new').addEventListener('click', () => {
    const s = sheet(html`<h2>Nouvelle classe</h2><form class="form" id="f" novalidate>
      <div class="field"><label for="n">Nom</label><input class="input" id="n" name="name" maxlength="80" placeholder="Ex. : 6e A"></div>
      <div class="grid c2"><div class="field"><label for="l">Niveau</label><select class="input" id="l" name="level">${LEVELS.map((l) => html`<option ${l === 'Secondaire' ? 'selected' : ''}>${l}</option>`)}</select></div><div class="field"><label for="y">Année scolaire</label><input class="input" id="y" name="year" maxlength="20" placeholder="2026-2027"></div></div>
      <div class="field"><label for="s">Section (facultatif)</label><input class="input" id="s" name="section" maxlength="80" placeholder="Ex. : Scientifique"></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Créer</button></div></form>`);
    const f = s.el.querySelector('#f');
    f.addEventListener('submit', async (e) => { e.preventDefault(); clearErrors(f); const d = formData(f); if (!d.name) return setFieldError(f, 'name', 'Donnez un nom à la classe.');
      await busy(f.querySelector('[type=submit]'), async () => { const { error } = await db.from('classes').insert({ school_id: schoolId(), name: d.name, level: d.level, year: d.year, section: d.section }); if (error) return toast(friendly(error), 'bad'); toast('Classe créée.', 'ok'); s.close(); await bust('classes'); rows = await load(); draw(); }); });
  });
}

export async function classDetail(ctx) {
  const id = ctx.params.id; top({ title: 'Classe', back: '/gestion/classes' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const today = new Date().toISOString().slice(0, 10);
  const load = async () => {
    const [c, st, tp, ab, all] = await Promise.all([
      db.from('classes').select('*').eq('id', id).maybeSingle(),
      db.from('class_members').select('student_id, profiles!class_members_student_profile(full_name, avatar_path)').eq('class_id', id),
      db.from('teacher_assignments').select('id, teacher_id, subjects(name), profiles!teacher_assignments_teacher_profile(full_name, avatar_path)').eq('class_id', id),
      db.from('absences').select('id, student_id, justified').eq('class_id', id).eq('date', today),
      db.from('school_members').select('user_id, profiles(full_name, avatar_path)').eq('school_id', schoolId()).eq('role', 'student').eq('status', 'active'),
    ]);
    const err = c.error || st.error || tp.error || ab.error || all.error; if (err) throw err;
    return { c: c.data, st: st.data, tp: tp.data, ab: ab.data, all: all.data };
  };
  let d; try { d = await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('graduation-cap', 'Classe indisponible', friendly(e))}</div>`); }
  if (!ctx.alive()) return; if (!d.c) return mount(ctx.el, html`<div class="page narrow">${empty('graduation-cap', 'Classe introuvable', '', html`<a class="btn" href="#/gestion/classes">Retour</a>`)}</div>`);
  const draw = () => {
    const absent = new Map(d.ab.map((a) => [a.student_id, a])); const inClass = new Set(d.st.map((s) => s.student_id));
    const free = d.all.filter((s) => !inClass.has(s.user_id));
    const sorted = [...d.st].sort((a, b) => (a.profiles?.full_name || '').localeCompare(b.profiles?.full_name || ''));
    mount(ctx.el, html`<div class="page narrow"><section class="card col"><div class="row between"><h1>${d.c.name}</h1>${badge(d.c.level)}</div><p class="muted">${d.c.section || ''}${d.c.year ? ` · ${d.c.year}` : ''}</p><div class="row wrap"><a class="btn small" href="#/gestion/emploi">${ic('calendar-days')}Emploi du temps</a><button class="btn small outline-danger" id="del">${ic('trash-2')}Supprimer la classe</button></div></section>
      <section class="card col"><h3>Professeurs et matières</h3>${d.tp.length ? html`<div class="list">${d.tp.map((t) => html`<div class="item">${avatar(t.profiles, 's')}<span class="grow"><strong>${t.subjects?.name}</strong><span>${t.profiles?.full_name}</span></span><button class="btn small ghost icon" data-rmt="${t.id}" aria-label="Retirer">${ic('x')}</button></div>`)}</div>` : html`<p class="muted">Aucun professeur. Attribuez-les depuis « Membres → Classes et matières ».</p>`}</section>
      <section class="card col"><div class="row between"><h3>Élèves (${d.st.length})</h3></div>
        ${free.length ? html`<form class="row" id="add"><select class="input grow" name="s" aria-label="Élève à ajouter">${free.map((s) => html`<option value="${s.user_id}">${s.profiles?.full_name}</option>`)}</select><button class="btn primary" type="submit">${ic('plus')}Ajouter</button></form>` : html`<p class="muted small">Tous les élèves actifs sont déjà dans une classe ou aucun élève n’est encore validé.</p>`}
        ${sorted.length ? html`<p class="muted small">Présences du jour : appuyez sur « Absent » pour enregistrer une absence aujourd’hui.</p><div class="list">${sorted.map((s) => { const a = absent.get(s.student_id); return html`<div class="item" style="flex-wrap:wrap">${avatar(s.profiles, 's')}<span class="grow"><strong>${s.profiles?.full_name}</strong>${a ? html`<span>Absent aujourd’hui${a.justified ? ' (justifié)' : ''}</span>` : ''}</span>
          <button class="btn small ${a ? 'danger' : ''}" data-abs="${s.student_id}">${a ? 'Annuler l’absence' : 'Absent'}</button>${a && !a.justified ? html`<button class="btn small" data-just="${a.id}">Justifier</button>` : ''}<button class="btn small ghost icon" data-rms="${s.student_id}" aria-label="Retirer de la classe">${ic('x')}</button></div>`; })}</div>` : ''}</section></div>`);
  };
  draw();
  const refresh = async () => { try { d = await load(); draw(); } catch (e) { toast(friendly(e), 'bad'); } };
  ctx.el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'del') { if (!(await confirmBox({ title: 'Supprimer cette classe ?', text: 'Ses cours, devoirs et quiz seront supprimés. Action définitive.', ok: 'Supprimer', danger: true }))) return; const { error } = await db.from('classes').delete().eq('id', id); if (error) return toast(friendly(error), 'bad'); await bust('classes', 'my-classes'); toast('Classe supprimée.', 'ok'); history.back(); }
    if (t.dataset.rmt) { const { error } = await db.from('teacher_assignments').delete().eq('id', t.dataset.rmt); if (error) return toast(friendly(error), 'bad'); await bust('links'); refresh(); }
    if (t.dataset.rms) { if (!(await confirmBox({ title: 'Retirer cet élève de la classe ?', ok: 'Retirer', danger: true }))) return; const { error } = await db.from('class_members').delete().eq('class_id', id).eq('student_id', t.dataset.rms); if (error) return toast(friendly(error), 'bad'); refresh(); }
    if (t.dataset.abs) { await busy(t, async () => { const a = d.ab.find((x) => x.student_id === t.dataset.abs); const { error } = a ? await db.from('absences').delete().eq('id', a.id) : await db.from('absences').insert({ school_id: schoolId(), class_id: id, student_id: t.dataset.abs, date: today, recorded_by: S.user.id }); if (error) return toast(friendly(error), 'bad'); await refresh(); }); }
    if (t.dataset.just) { await busy(t, async () => { const { error } = await db.from('absences').update({ justified: true }).eq('id', t.dataset.just); if (error) return toast(friendly(error), 'bad'); await refresh(); }); }
  });
  ctx.el.addEventListener('submit', async (e) => { if (e.target.id !== 'add') return; e.preventDefault(); await busy(e.target.querySelector('[type=submit]'), async () => { const { error } = await db.from('class_members').insert({ school_id: schoolId(), class_id: id, student_id: e.target.elements.s.value }); if (error) return toast(friendly(error), 'bad'); toast('Élève ajouté.', 'ok'); refresh(); }); });
}

export async function subjects(ctx) {
  top({ title: 'Matières', back: '/gestion' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const load = async () => { const { data, error } = await db.from('subjects').select('*').eq('school_id', schoolId()).order('name'); if (error) throw error; return data; };
  let rows; try { rows = await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('book', 'Matières indisponibles', friendly(e))}</div>`); }
  if (!ctx.alive()) return;
  const draw = () => mount(ctx.el.querySelector('#rows'), rows.length ? html`<div class="card"><div class="list">${rows.map((s) => html`<div class="item"><span class="icobox s" style="background:${s.color}33;color:${s.color}">${ic('book')}</span><span class="grow"><strong>${s.name}</strong><span>Coefficient ${nf(s.coefficient, 1)}</span></span><button class="btn small icon" data-ed="${s.id}" aria-label="Modifier">${ic('pencil')}</button><button class="btn small icon outline-danger" data-rm="${s.id}" aria-label="Supprimer">${ic('trash-2')}</button></div>`)}</div></div>` : empty('book', 'Aucune matière', 'Ajoutez les matières enseignées (Mathématiques, Français, Physique…).'));
  mount(ctx.el, html`<div class="page narrow"><div class="section-title"><h1>Matières</h1><button class="btn primary small" id="new">${ic('plus')}Nouvelle</button></div><div id="rows"></div></div>`);
  draw();
  const form = (cur) => {
    const s = sheet(html`<h2>${cur ? 'Modifier la matière' : 'Nouvelle matière'}</h2><form class="form" id="f" novalidate>
      <div class="field"><label for="n">Nom</label><input class="input" id="n" name="name" maxlength="80" value="${cur?.name || ''}"></div>
      <div class="grid c2"><div class="field"><label for="k">Coefficient</label><input class="input" id="k" name="coef" type="number" min="0.5" max="20" step="0.5" value="${cur?.coefficient ?? 1}"></div><div class="field"><label for="c">Couleur</label><input class="input" id="c" name="color" type="color" value="${cur?.color || '#10B981'}" style="padding:0.25rem"></div></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div></form>`);
    const f = s.el.querySelector('#f');
    f.addEventListener('submit', async (e) => { e.preventDefault(); clearErrors(f); const d = formData(f); if (!d.name) return setFieldError(f, 'name', 'Donnez un nom.');
      await busy(f.querySelector('[type=submit]'), async () => { const row = { name: d.name, coefficient: Number(d.coef) || 1, color: d.color }; const { error } = cur ? await db.from('subjects').update(row).eq('id', cur.id) : await db.from('subjects').insert({ ...row, school_id: schoolId() }); if (error) return toast(friendly(error), 'bad'); toast('Matière enregistrée.', 'ok'); s.close(); await bust('subjects'); rows = await load(); draw(); }); });
  };
  ctx.el.querySelector('#new').addEventListener('click', () => form(null));
  ctx.el.querySelector('#rows').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-ed]'); if (ed) return form(rows.find((x) => x.id === ed.dataset.ed));
    const rm = e.target.closest('[data-rm]'); if (!rm) return;
    if (!(await confirmBox({ title: 'Supprimer cette matière ?', text: 'Les cours et devoirs liés seront supprimés.', ok: 'Supprimer', danger: true }))) return;
    const { error } = await db.from('subjects').delete().eq('id', rm.dataset.rm); if (error) return toast(friendly(error), 'bad'); await bust('subjects'); rows = await load(); draw();
  });
}

export async function timetable(ctx) {
  top({ title: 'Emploi du temps', back: '/gestion' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const [cls, subs, links] = await Promise.all([D.classes(), D.subjects(), D.teacherLinks()]).catch((e) => { toast(friendly(e), 'bad'); return [[], [], []]; });
  if (!ctx.alive()) return;
  if (!cls.length || !subs.length) return mount(ctx.el, html`<div class="page narrow">${empty('calendar-days', 'Classes et matières nécessaires', 'Créez d’abord au moins une classe et une matière.', html`<a class="btn primary" href="#/gestion/classes">Classes</a>`)}</div>`);
  let cur = cls[0].id; let rows = [];
  const load = async () => { const { data, error } = await db.from('timetables').select('*, subjects(name), profiles!timetables_teacher_profile(full_name, avatar_path)').eq('class_id', cur).order('start_time'); if (error) throw error; rows = data; };
  const draw = () => mount(ctx.el.querySelector('#rows'), rows.length ? html`<div class="col">${DAYS.map((name, i) => { const day = rows.filter((r) => r.weekday === i + 1); return day.length ? html`<div class="card"><h3>${name}</h3><div class="list">${day.map((t) => html`<div class="item"><span class="grow"><strong>${t.subjects?.name}</strong><span>${t.start_time.slice(0, 5)} – ${t.end_time.slice(0, 5)}${t.room ? ` · salle ${t.room}` : ''}${t.profiles?.full_name ? ` · ${t.profiles.full_name}` : ''}</span></span><button class="btn small icon outline-danger" data-rm="${t.id}" aria-label="Supprimer ce cours">${ic('trash-2')}</button></div>`)}</div></div>` : ''; })}</div>` : empty('calendar-days', 'Aucun cours', 'Ajoutez les cours de cette classe.'));
  mount(ctx.el, html`<div class="page narrow"><div class="section-title"><h1>Emploi du temps</h1><button class="btn primary small" id="new">${ic('plus')}Ajouter un cours</button></div>
    <select class="input" id="cl" aria-label="Classe">${cls.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select><div id="rows"></div></div>`);
  const refresh = async () => { try { await load(); draw(); } catch (e) { toast(friendly(e), 'bad'); } };
  await refresh();
  ctx.el.querySelector('#cl').addEventListener('change', (e) => { cur = e.target.value; refresh(); });
  ctx.el.querySelector('#rows').addEventListener('click', async (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; const { error } = await db.from('timetables').delete().eq('id', b.dataset.rm); if (error) return toast(friendly(error), 'bad'); refresh(); });
  ctx.el.querySelector('#new').addEventListener('click', () => {
    const s = sheet(html`<h2>Ajouter un cours</h2><form class="form" id="f" novalidate>
      <div class="field"><label for="d">Jour</label><select class="input" id="d" name="day">${DAYS.map((n, i) => html`<option value="${i + 1}">${n}</option>`)}</select></div>
      <div class="field"><label for="m">Matière</label><select class="input" id="m" name="subject">${subs.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></div>
      <div class="grid c2"><div class="field"><label for="a">Début</label><input class="input" id="a" name="start" type="time" value="08:00"></div><div class="field"><label for="b">Fin</label><input class="input" id="b" name="end" type="time" value="09:00"></div></div>
      <div class="grid c2"><div class="field"><label for="t">Professeur</label><select class="input" id="t" name="teacher"></select></div><div class="field"><label for="r">Salle</label><input class="input" id="r" name="room" maxlength="40"></div></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Ajouter</button></div></form>`);
    const f = s.el.querySelector('#f');
    const fill = () => { const t = links.filter((l) => l.class_id === cur && l.subject_id === f.elements.subject.value); mount(f.elements.teacher, html`<option value="">Non précisé</option>${t.map((l) => html`<option value="${l.teacher_id}">${l.profiles?.full_name}</option>`)}`); };
    fill(); f.elements.subject.addEventListener('change', fill);
    f.addEventListener('submit', async (e) => { e.preventDefault(); clearErrors(f); const d = formData(f); if (d.end <= d.start) return setFieldError(f, 'end', 'L’heure de fin doit être après le début.');
      await busy(f.querySelector('[type=submit]'), async () => { const { error } = await db.from('timetables').insert({ school_id: schoolId(), class_id: cur, subject_id: d.subject, teacher_id: d.teacher || null, weekday: Number(d.day), start_time: d.start, end_time: d.end, room: d.room }); if (error) return toast(friendly(error), 'bad'); toast('Cours ajouté.', 'ok'); s.close(); refresh(); }); });
  });
}
