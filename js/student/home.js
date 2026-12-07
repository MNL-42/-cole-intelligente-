// Tableau de bord de l'élève.
import { db } from '../supabase.js';
import { S, school } from '../auth.js';
import * as D from '../data.js';
import { banner } from '../images.js';
import { html, ic, mount, progress, empty, dueIn, dDate, dTime, avatar, firstName, skeleton, subjectIcon, raw } from '../ui.js';
import { canMessage } from '../permissions.js';
import { N } from '../notifications.js';
import { live } from '../live.js';
import { friendly } from '../errors.js';

export async function dashboard(ctx) {
  mount(ctx.el, html`<div class="page">${skeleton(5)}</div>`);
  let data;
  try { data = await load(); } catch (e) { return mount(ctx.el, html`<div class="page"><div class="empty"><span class="icobox c-ro">${ic('circle-alert')}</span><h3>Chargement impossible</h3><p>${friendly(e)}</p><button class="btn primary" onclick="location.reload()">Réessayer</button></div></div>`); }
  if (!ctx.alive()) return;
  draw(ctx, data);
  const off = live('sos_requests', `student_id=eq.${S.user.id}`, async () => { try { data = await load(); if (ctx.alive()) draw(ctx, data); } catch { /* ignoré */ } }, { poll: 60000 });
  ctx.onLeave(off);
}

async function load() {
  const classes = await D.myClasses();
  const ids = classes.map((c) => c.id);
  const now = new Date(Date.now() - 7 * 864e5).toISOString();
  const [stats, assigns, mine, tt, res, links, notifs] = await Promise.all([
    D.lessonStats(),
    ids.length ? D.q('dash-assign', () => db.from('assignments').select('id,title,kind,due_at,subjects(name)').in('class_id', ids).eq('published', true).gte('due_at', now).order('due_at').limit(30)) : [],
    D.q('dash-subs', () => db.from('submissions').select('assignment_id, submitted_at, score, graded_at').eq('student_id', S.user.id)),
    ids.length ? D.q('dash-tt', () => db.from('timetables').select('*, subjects(name,color)').in('class_id', ids).eq('weekday', D.weekday()).order('start_time')) : [],
    D.q('dash-res', () => db.from('resources').select('id,title,category,subjects(name)').order('created_at', { ascending: false }).limit(3)),
    D.teacherLinks(),
    D.q('dash-notif', () => db.from('notifications').select('id,title,body,link,created_at,read_at').eq('user_id', S.user.id).is('read_at', null).order('created_at', { ascending: false }).limit(3)),
  ]);
  return { classes, stats, assigns, mine, tt, res, links: links.filter((l) => ids.includes(l.class_id)), notifs };
}

function draw(ctx, d) {
  const sc = school(); const p = S.profile;
  const pctv = d.stats.total ? Math.round((d.stats.done / d.stats.total) * 100) : 0;
  const subMap = new Map(d.mine.map((s) => [s.assignment_id, s]));
  const todo = d.assigns.filter((a) => a.kind === 'devoir' && !subMap.get(a.id)?.submitted_at && new Date(a.due_at) > new Date(Date.now() - 864e5)).slice(0, 4);
  const evals = d.assigns.filter((a) => a.kind !== 'devoir' && new Date(a.due_at) >= new Date()).slice(0, 3);
  const next = d.stats.lessons.filter((l) => !d.stats.doneSet?.has(l.id))
    .sort((a, b) => (a.course.created_at === b.course.created_at ? a.position - b.position : a.course.created_at < b.course.created_at ? -1 : 1))[0];
  const teachers = [...new Map(d.links.map((l) => [l.teacher_id, l])).values()];
  const recent = [...(d.stats.courses || [])].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 4);
  mount(ctx.el, html`
  <div class="page">
    <section class="row hello" style="gap:0.875rem">
      ${avatar(p, 'l', S.avatar)}
      <div class="grow">
        <h1>Bonjour ${firstName(p?.full_name) || 'à vous'} !</h1>
        <p class="muted">Apprendre aujourd’hui, c’est réussir demain.</p>
        <div class="row wrap" style="margin-top:0.5rem;gap:0.375rem"><span class="badge gold">${ic('school')}${sc?.name}</span>${d.classes.map((c) => html`<span class="badge">${c.name}</span>`)}</div>
      </div>
    </section>
    ${banner('eleves_concentres')}

    ${!d.classes.length ? html`<div class="banner info">${ic('info')}Vous n’êtes pas encore placé(e) dans une classe : l’administration doit vous y inscrire pour afficher vos cours.</div>` : ''}

    <section class="grid d2">
      <div class="col">
        <div class="card">
          <div class="row between"><h3>Ma progression</h3><span class="bignum gold" style="font-size:1.6rem">${pctv}%</span></div>
          ${progress(pctv, 'gold')}
          <p class="small muted" style="margin-top:0.5rem">${d.stats.total ? `${d.stats.done} leçon${d.stats.done > 1 ? 's' : ''} terminée${d.stats.done > 1 ? 's' : ''} sur ${d.stats.total}` : 'Les leçons publiées par vos professeurs apparaîtront ici.'}</p>
        </div>

        ${next ? html`<a class="card link row" href="#/lecon/${next.id}" style="gap:0.875rem">
          <span class="icobox c-bl">${ic('play')}</span>
          <span class="grow"><span class="small gold" style="font-weight:700">COURS DU JOUR</span><strong style="display:block">${next.course.subjects?.name || 'Cours'}</strong><span class="muted small ellipsis" style="display:block">Leçon : ${next.title}</span></span>${ic('chevron-right')}</a>` : ''}

        <div class="tiles dup">
          <a class="tile" href="#/cours"><span class="icobox c-em">${ic('book-open')}</span>Cours</a>
          <a class="tile" href="#/bibliotheque"><span class="icobox c-bl">${ic('library')}</span>Bibliothèque</a>
          <a class="tile sos" href="#/sos"><span class="icobox">${ic('triangle-alert')}</span>SOS${N.byKind.sos ? html`<span class="navbadge">${N.byKind.sos}</span>` : ''}</a>
          <a class="tile" href="#/quiz"><span class="icobox c-or">${ic('circle-help')}</span>Quiz</a>
          <a class="tile" href="#/emploi-du-temps"><span class="icobox c-vi">${ic('calendar-days')}</span>Emploi du temps</a>
          <a class="tile" href="#/progression"><span class="icobox c-tq">${ic('chart-column')}</span>Résultats</a>
        </div>

        <div class="card">
          <div class="section-title"><h3>Devoirs à rendre</h3><a class="small" href="#/devoirs">Voir tout</a></div>
          ${todo.length ? html`<div class="list">${todo.map((a) => { const du = dueIn(a.due_at); return html`<a class="item" href="#/devoirs/${a.id}"><span class="icobox s c-or">${ic('clipboard-list')}</span><span class="grow"><strong>${a.title}</strong><span>${a.subjects?.name || ''}</span></span><span class="badge ${du.cls}">${du.txt}</span></a>`; })}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucun devoir à rendre pour le moment.</p>`}
        </div>

        ${evals.length ? html`<div class="card"><h3>Prochaines évaluations</h3><div class="list">${evals.map((a) => html`<a class="item" href="#/devoirs/${a.id}"><span class="icobox s c-ro">${ic('timer')}</span><span class="grow"><strong>${a.title}</strong><span>${a.kind === 'examen' ? 'Examen' : 'Interrogation'} · ${a.subjects?.name || ''}</span></span><span class="badge warn">${dDate(a.due_at)}</span></a>`)}</div></div>` : ''}
      </div>

      <aside class="col">
        <div class="card"><div class="section-title"><h3>Aujourd’hui</h3><a class="small" href="#/emploi-du-temps">Semaine</a></div>
          ${d.tt.length ? html`<div class="list">${d.tt.map((t) => { const [i, c] = subjectIcon(t.subjects?.name); return html`<div class="item"><span class="icobox s ${c}">${ic(i)}</span><span class="grow"><strong>${t.subjects?.name}</strong><span>${t.start_time.slice(0, 5)} – ${t.end_time.slice(0, 5)}${t.room ? ` · salle ${t.room}` : ''}</span></span></div>`; })}</div>` : html`<p class="muted" style="padding:0.625rem 0">Pas de cours inscrit à l’emploi du temps aujourd’hui.</p>`}
        </div>

        <div class="card"><div class="section-title"><h3>Cours récents</h3><a class="small" href="#/cours">Tous</a></div>
          ${recent.length ? html`<div class="list">${recent.map((c) => { const [i, col] = subjectIcon(c.subjects?.name); return html`<a class="item" href="#/cours/${c.id}"><span class="icobox s ${col}">${ic(i)}</span><span class="grow"><strong>${c.title}</strong><span>${c.subjects?.name || ''} · ${(c.lessons || []).length} leçon${(c.lessons || []).length > 1 ? 's' : ''}</span></span></a>`; })}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucun cours publié pour l’instant.</p>`}
        </div>

        <div class="card"><div class="section-title"><h3>Bibliothèque</h3><a class="small" href="#/bibliotheque">Ouvrir</a></div>
          ${d.res.length ? html`<div class="list">${d.res.map((r) => html`<a class="item" href="#/lire/${r.id}"><span class="icobox s c-bl">${ic('file-text')}</span><span class="grow"><strong class="ellipsis">${r.title}</strong><span>${r.subjects?.name || 'Document'}</span></span></a>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">La bibliothèque de l’école est encore vide.</p>`}
        </div>

        ${teachers.length ? html`<div class="card"><h3>Mes professeurs</h3><div class="list">${teachers.map((t) => html`<div class="item">${avatar({ full_name: t.profiles?.full_name, avatar_path: t.profiles?.avatar_path }, 's')}<span class="grow"><strong>${t.profiles?.full_name || 'Professeur'}</strong><span>${d.links.filter((x) => x.teacher_id === t.teacher_id).map((x) => x.subjects?.name).filter(Boolean).join(', ')}</span></span>${canMessage() ? html`<a class="btn small icon" href="#/messages/nouveau?avec=${t.teacher_id}" aria-label="Écrire">${ic('message-circle')}</a>` : ''}</div>`)}</div></div>` : ''}

        ${d.notifs.length ? html`<div class="card"><div class="section-title"><h3>Notifications</h3><a class="small" href="#/notifications">Tout voir</a></div><div class="list">${d.notifs.map((n) => html`<a class="item" href="${n.link || '#/notifications'}"><span class="dot ok"></span><span class="grow"><strong>${n.title}</strong><span class="clamp2">${n.body}</span></span></a>`)}</div></div>` : ''}
      </aside>
    </section>
  </div>`);
}
export { dTime, empty, raw };
