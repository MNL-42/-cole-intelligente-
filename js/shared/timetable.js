// Emploi du temps de la semaine.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, empty, skeleton, subjectIcon } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';

export const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

export async function view(ctx) {
  top({ title: 'Emploi du temps' });
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  let rows, classes = [];
  try {
    if (role() === 'parent') {
      const links = await D.q('tt-links', () => db.from('parent_links').select('student_id').eq('parent_id', S.user.id).eq('status', 'active'));
      const ids = links.length ? (await D.q('tt-kids', () => db.from('class_members').select('class_id').in('student_id', links.map((l) => l.student_id)))).map((x) => x.class_id) : [];
      classes = (await D.classes()).filter((c) => ids.includes(c.id));
    } else classes = await D.myClasses();
    const ids = classes.map((c) => c.id);
    rows = ids.length ? await D.q('tt-all', () => { let b = db.from('timetables').select('*, subjects(name,color), classes(name), profiles!timetables_teacher_profile(full_name, avatar_path)').in('class_id', ids).order('start_time'); if (role() === 'teacher') b = b.eq('teacher_id', S.user.id); return b; }) : [];
  } catch (e) { return mount(ctx.el, html`<div class="page">${empty('calendar-days', 'Emploi du temps indisponible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  let cls = classes.length > 1 && role() !== 'teacher' ? classes[0].id : 'all';
  const today = D.weekday();
  const draw = () => {
    const list = rows.filter((r) => cls === 'all' || r.class_id === cls);
    mount(ctx.el.querySelector('#days'), list.length ? html`<div class="grid auto">${DAYS.map((name, i) => { const day = list.filter((r) => r.weekday === i + 1); return day.length || i < 5 ? html`<section class="card ${i + 1 === today ? 'gold' : ''}"><h3>${name}${i + 1 === today ? html` <span class="badge gold">Aujourd’hui</span>` : ''}</h3>
      ${day.length ? html`<div class="list">${day.map((t) => { const [ico, col] = subjectIcon(t.subjects?.name); return html`<div class="item"><span class="icobox s ${col}">${ic(ico)}</span><span class="grow"><strong>${t.subjects?.name}</strong><span>${t.start_time.slice(0, 5)} – ${t.end_time.slice(0, 5)}${t.room ? ` · salle ${t.room}` : ''}${role() === 'teacher' || classes.length > 1 ? ` · ${t.classes?.name}` : t.profiles?.full_name ? ` · ${t.profiles.full_name}` : ''}</span></span></div>`; })}</div>` : html`<p class="muted small" style="padding:0.5rem 0">Pas de cours.</p>`}</section>` : ''; })}</div>`
      : empty('calendar-days', 'Emploi du temps vide', role() === 'school_admin' ? 'Ajoutez les cours de la semaine dans Gestion → Emploi du temps.' : 'L’administration n’a pas encore saisi l’emploi du temps.'));
    ctx.el.querySelectorAll('[data-c]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === cls)));
  };
  mount(ctx.el, html`<div class="page"><div class="section-title"><h1>Emploi du temps</h1>${role() === 'school_admin' ? html`<a class="btn small" href="#/gestion/emploi">${ic('pencil')}Modifier</a>` : ''}</div>
    ${classes.length > 1 ? html`<div class="chips">${role() === 'teacher' ? html`<button class="chip" data-c="all">Toutes</button>` : ''}${classes.map((c) => html`<button class="chip" data-c="${c.id}">${c.name}</button>`)}</div>` : ''}<div id="days"></div></div>`);
  draw();
  ctx.el.querySelector('.chips')?.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) { cls = b.dataset.c; draw(); } });
}
export { schoolId };
