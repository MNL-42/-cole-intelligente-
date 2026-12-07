// Tableau de bord du professeur.
import { db } from '../supabase.js';
import { S, school } from '../auth.js';
import * as D from '../data.js';
import { banner } from '../images.js';
import { html, ic, mount, empty, skeleton, avatar, firstName, dRel, dDateTime, subjectIcon, badge } from '../ui.js';
import { friendly } from '../errors.js';
import { N } from '../notifications.js';
import { live } from '../live.js';

async function load() {
  const me = S.user.id;
  const [links, sos, subs, tt] = await Promise.all([
    D.teacherLinks(me),
    D.q('t-sos', () => db.from('sos_requests').select('id, description, status, updated_at, subjects(name), classes(name), student:profiles!sos_student_profile(full_name, avatar_path)').eq('teacher_id', me).neq('status', 'resolved').order('updated_at', { ascending: false }).limit(20)),
    D.q('t-subs', () => db.from('submissions').select('assignment_id, student_id, submitted_at, assignments!inner(id,title,teacher_id,classes(name))').not('submitted_at', 'is', null).is('graded_at', null).eq('assignments.teacher_id', me).limit(100)),
    D.q('t-tt', () => db.from('timetables').select('*, subjects(name), classes(name)').eq('teacher_id', me).eq('weekday', D.weekday()).order('start_time')),
  ]);
  return { links, sos, subs, tt };
}

export async function dashboard(ctx) {
  mount(ctx.el, html`<div class="page">${skeleton(5)}</div>`);
  let d; try { d = await load(); } catch (e) { return mount(ctx.el, html`<div class="page">${empty('circle-alert', 'Chargement impossible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  const draw = () => {
    const pending = d.sos.filter((s) => s.status === 'pending');
    const byA = new Map(); d.subs.forEach((s) => { const k = s.assignment_id; if (!byA.has(k)) byA.set(k, { a: s.assignments, n: 0 }); byA.get(k).n++; });
    const classes = [...new Map(d.links.map((l) => [l.class_id, l.classes])).values()].filter(Boolean);
    mount(ctx.el, html`<div class="page">
      <section class="row hello" style="gap:0.875rem">${avatar(S.profile, 'l', S.avatar)}<div class="grow"><h1>Bonjour ${firstName(S.profile?.full_name) || ''} !</h1><p class="muted">Espace professeur</p><div class="row wrap" style="margin-top:0.5rem;gap:0.375rem"><span class="badge gold">${ic('school')}${school()?.name}</span>${classes.map((c) => html`<span class="badge">${c.name}</span>`)}</div></div></section>
    ${banner('professeur_classe')}
      ${!d.links.length ? html`<div class="banner info">${ic('info')}Aucune classe ne vous est encore attribuée : l’administration doit le faire pour que vous puissiez créer des cours et des devoirs.</div>` : ''}
      <div class="tiles">
        <a class="tile sos" href="#/sos"><span class="icobox">${ic('triangle-alert')}</span>SOS${pending.length ? html`<span class="navbadge">${pending.length}</span>` : ''}</a>
        <a class="tile" href="#/cours"><span class="icobox c-em">${ic('book-open')}</span>Mes cours</a>
        <a class="tile" href="#/devoirs"><span class="icobox c-or">${ic('clipboard-list')}</span>Devoirs${d.subs.length ? html`<span class="navbadge">${d.subs.length}</span>` : ''}</a>
        <a class="tile" href="#/quiz"><span class="icobox c-bl">${ic('circle-help')}</span>Quiz</a>
        <a class="tile" href="#/bibliotheque"><span class="icobox c-vi">${ic('library')}</span>Bibliothèque</a>
        <a class="tile" href="#/emploi-du-temps"><span class="icobox c-tq">${ic('calendar-days')}</span>Emploi du temps</a></div>
      <section class="grid d2"><div class="col">
        <div class="card"><div class="section-title"><h3>Demandes SOS à traiter</h3><a class="small" href="#/sos">Voir tout</a></div>
          ${d.sos.length ? html`<div class="list">${d.sos.slice(0, 5).map((s) => html`<a class="item" href="#/sos/${s.id}">${avatar(s.student, 's')}<span class="grow"><strong class="ellipsis">${s.student?.full_name || 'Élève'}</strong><span class="clamp2">${s.description}</span><span>${s.subjects?.name} · ${s.classes?.name} · ${dRel(s.updated_at)}</span></span>${badge(s.status === 'pending' ? 'En attente' : 'En cours', s.status === 'pending' ? 'warn' : 'info')}</a>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune demande en attente.</p>`}</div>
        <div class="card"><div class="section-title"><h3>Copies à corriger</h3><a class="small" href="#/devoirs">Devoirs</a></div>
          ${byA.size ? html`<div class="list">${[...byA.values()].map((x) => html`<a class="item" href="#/devoirs/${x.a.id}"><span class="icobox s c-or">${ic('inbox')}</span><span class="grow"><strong>${x.a.title}</strong><span>${x.a.classes?.name}</span></span>${badge(`${x.n} à corriger`, 'warn')}</a>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune copie en attente de correction.</p>`}</div></div>
      <aside class="col"><div class="card"><div class="section-title"><h3>Aujourd’hui</h3><a class="small" href="#/emploi-du-temps">Semaine</a></div>
        ${d.tt.length ? html`<div class="list">${d.tt.map((t) => { const [i, c] = subjectIcon(t.subjects?.name); return html`<div class="item"><span class="icobox s ${c}">${ic(i)}</span><span class="grow"><strong>${t.subjects?.name} — ${t.classes?.name}</strong><span>${t.start_time.slice(0, 5)} – ${t.end_time.slice(0, 5)}${t.room ? ` · salle ${t.room}` : ''}</span></span></div>`; })}</div>` : html`<p class="muted" style="padding:0.625rem 0">Pas de cours inscrit aujourd’hui.</p>`}</div>
        <div class="card"><h3>Mes classes</h3>${classes.length ? html`<div class="list">${classes.map((c) => html`<div class="item"><span class="icobox s c-bl">${ic('users')}</span><span class="grow"><strong>${c.name}</strong><span>${d.links.filter((l) => l.class_id === c.id).map((l) => l.subjects?.name).join(', ')}</span></span></div>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune classe.</p>`}</div></aside></section></div>`);
  };
  draw();
  const reload = async () => { try { d = await load(); if (ctx.alive()) draw(); } catch { /* ignoré */ } };
  ctx.onLeave(live('sos_requests', `teacher_id=eq.${S.user.id}`, reload, { poll: 30000 }));
}
export { N, dDateTime };
