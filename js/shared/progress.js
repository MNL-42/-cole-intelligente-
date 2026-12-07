// Résultats et suivi : moyennes par matière, notes, quiz, absences (élève, parent, professeur, administration).
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, empty, skeleton, badge, progress, nf, on20, dDate, grade } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { school } from '../auth.js';

export const mine = (ctx) => results(ctx, S.user.id, true);
export const child = (ctx) => results(ctx, ctx.params.id, ctx.params.id === S.user.id);

async function results(ctx, sid, self) {
  top({ title: self ? 'Mes résultats' : 'Suivi', back: self ? '/accueil' : true });
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  let d;
  try {
    const run = (name, fn) => D.q(`res:${sid}:${name}`, fn);
    const [prof, subs, tries, subjects, abs, done] = await Promise.all([
      run('p', () => db.from('profiles').select('full_name').eq('id', sid).maybeSingle()),
      run('s', () => db.from('submissions').select('score, graded_at, assignments(id,title,kind,max_score,subject_id,subjects(name))').eq('student_id', sid).not('graded_at', 'is', null).not('score', 'is', null).order('graded_at', { ascending: false }).limit(200)),
      run('q', () => db.from('quiz_attempts').select('score, max_score, finished_at, quizzes(title,subject_id,subjects(name))').eq('student_id', sid).eq('needs_review', false).not('finished_at', 'is', null).order('finished_at', { ascending: false }).limit(200)),
      D.subjects(),
      run('a', () => db.from('absences').select('date, justified, note, classes(name)').eq('student_id', sid).order('date', { ascending: false }).limit(40)),
      run('l', () => db.from('lesson_progress').select('lesson_id').eq('student_id', sid)),
    ]);
    d = { prof, subs, tries, subjects, abs, done };
  } catch (e) { return mount(ctx.el, html`<div class="page">${empty('chart-column', 'Résultats indisponibles', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  if (!self && !d.prof) return mount(ctx.el, html`<div class="page">${empty('lock', 'Accès non autorisé', 'Vous ne pouvez pas consulter ce suivi.')}</div>`);
  const coef = new Map(d.subjects.map((s) => [s.id, +s.coefficient || 1]));
  const by = new Map(); const log = [];
  const add = (sid2, name, v, label, kind, at, txt) => { if (!by.has(sid2 || name)) by.set(sid2 || name, { id: sid2, name: name || 'Autres', vals: [] }); by.get(sid2 || name).vals.push(v); log.push({ label, kind, at, txt, v, name }); };
  d.subs.forEach((s) => { const a = s.assignments; if (a) add(a.subject_id, a.subjects?.name, on20(s.score, a.max_score), a.title, a.kind, s.graded_at, grade(s.score, a.max_score)); });
  d.tries.forEach((t) => { const q = t.quizzes; if (q && t.max_score) add(q.subject_id, q.subjects?.name, on20(t.score, t.max_score), q.title, 'quiz', t.finished_at, grade(t.score, t.max_score)); });
  const rows = [...by.values()].map((x) => ({ ...x, avg: x.vals.reduce((a, b) => a + b, 0) / x.vals.length, c: coef.get(x.id) || 1 })).sort((a, b) => a.name.localeCompare(b.name));
  const tot = rows.reduce((a, r) => a + r.c, 0); const overall = tot ? rows.reduce((a, r) => a + r.avg * r.c, 0) / tot : null;
  log.sort((a, b) => new Date(b.at) - new Date(a.at));
  const tone = (v) => (v >= 14 ? 'ok' : v >= 10 ? 'info' : 'bad');
  const KIND = { devoir: 'Devoir', interrogation: 'Interrogation', examen: 'Examen', quiz: 'Quiz' };
  mount(ctx.el, html`<div class="page">
    <div class="print-only"><h2>${school()?.name || ''}</h2><p>Relevé de notes de ${d.prof?.full_name || ''} · ${dDate(new Date())}</p></div>
    <div class="section-title"><h1>${self ? 'Mes résultats' : d.prof?.full_name || 'Élève'}</h1><button class="btn small no-print" id="print">${ic('download')}Imprimer</button></div>
    <section class="grid c3"><div class="stat"><b class="gold">${overall === null ? '–' : nf(overall, 1)}<small style="font-size:.9rem"> /20</small></b><span>Moyenne générale</span></div>
      <div class="stat"><b>${log.length}</b><span>Notes et quiz corrigés</span></div><div class="stat"><b>${d.done.length}</b><span>Leçons terminées</span></div></section>
    <section class="grid d2"><div class="col">
      <div class="card"><h3>Moyennes par matière</h3>${rows.length ? html`<div class="list">${rows.map((r) => html`<div class="item" style="flex-wrap:wrap"><span class="grow"><strong>${r.name}</strong><span>${r.vals.length} note${r.vals.length > 1 ? 's' : ''} · coefficient ${nf(r.c, 1)}</span></span>${badge(`${nf(r.avg, 1)} /20`, tone(r.avg))}<div style="flex-basis:100%">${progress((r.avg / 20) * 100, r.avg >= 10 ? '' : 'warn')}</div></div>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune note pour l’instant : elles apparaîtront ici dès que les professeurs auront corrigé.</p>`}</div>
      <div class="card"><h3>Dernières notes</h3>${log.length ? html`<div class="list">${log.slice(0, 15).map((l) => html`<div class="item"><span class="grow"><strong>${l.label}</strong><span>${KIND[l.kind] || ''} · ${l.name || ''} · ${dDate(l.at)}</span></span>${badge(l.txt, tone(l.v))}</div>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune note récente.</p>`}</div></div>
      <aside class="col"><div class="card"><h3>Absences</h3>${d.abs.length ? html`<div class="list">${d.abs.map((a) => html`<div class="item"><span class="icobox s ${a.justified ? 'c-em' : 'c-ro'}">${ic(a.justified ? 'check' : 'user-x')}</span><span class="grow"><strong>${dDate(a.date)}</strong><span>${a.classes?.name || ''}${a.note ? ` · ${a.note}` : ''}</span></span>${badge(a.justified ? 'Justifiée' : 'Non justifiée', a.justified ? 'ok' : 'warn')}</div>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune absence enregistrée.</p>`}</div></aside></section></div>`);
  ctx.el.querySelector('#print')?.addEventListener('click', () => window.print());
}
export { role, schoolId };
