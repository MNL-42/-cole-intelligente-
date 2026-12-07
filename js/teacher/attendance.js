// Appel : le professeur (ou l'administration) note les absents de sa classe pour un jour donné.
import { db } from '../supabase.js';
import { S, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, empty, skeleton, avatar, badge, toast, busy } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';

const day = () => new Date().toLocaleDateString('en-CA');
const mem = { get: () => { try { return localStorage.getItem('ei.appel'); } catch { return null; } }, set: (v) => { try { localStorage.setItem('ei.appel', v); } catch { /* ignoré */ } } };

export async function appel(ctx) {
  top({ title: 'Appel', back: '/accueil' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  let classes; try { classes = await D.myClasses(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('user-check', 'Appel indisponible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  if (!classes.length) return mount(ctx.el, html`<div class="page narrow">${empty('user-check', 'Aucune classe', 'Vous n’avez pas encore de classe. L’administration doit vous en attribuer une.')}</div>`);
  let cid = classes.find((c) => c.id === mem.get())?.id || classes[0].id; let date = day(); let students = []; let abs = [];
  const load = async () => {
    const [st, ab] = await Promise.all([D.classStudents(cid), db.from('absences').select('id, student_id, justified').eq('class_id', cid).eq('date', date)]);
    if (ab.error) throw ab.error;
    students = [...st].sort((a, b) => (a.profiles?.full_name || '').localeCompare(b.profiles?.full_name || '')); abs = ab.data;
  };
  const draw = () => {
    const away = new Map(abs.map((a) => [a.student_id, a]));
    mount(ctx.el.querySelector('#list'), students.length ? html`<div class="row between"><span class="muted small">${students.length - abs.length} présent${students.length - abs.length > 1 ? 's' : ''} · ${abs.length} absent${abs.length > 1 ? 's' : ''}</span></div>
      <div class="card pad0"><div class="list">${students.map((s) => { const a = away.get(s.student_id); return html`<div class="item" data-s="${s.student_id}">${avatar(s.profiles, 's')}<span class="grow"><strong>${s.profiles?.full_name || 'Élève'}</strong>${a ? html`<span>${a.justified ? 'Absence justifiée' : 'Absent'}</span>` : ''}</span>
        ${a && !a.justified ? html`<button class="btn small" data-just="${a.id}">Justifier</button>` : ''}<button class="btn small ${a ? 'danger' : ''}" data-abs="${s.student_id}" aria-pressed="${!!a}">${a ? 'Absent' : 'Présent'}</button></div>`; })}</div></div>` : empty('users', 'Classe vide', 'Aucun élève n’est inscrit dans cette classe.'));
  };
  const refresh = async () => { try { await load(); draw(); } catch (e) { toast(friendly(e), 'bad'); } };
  mount(ctx.el, html`<div class="page narrow"><h1>Appel</h1>
    <div class="grid c2"><div class="field"><label for="c">Classe</label><select class="input" id="c">${classes.map((c) => html`<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${c.name}</option>`)}</select></div>
      <div class="field"><label for="d">Date</label><input class="input" id="d" type="date" value="${date}" max="${day()}"></div></div><div id="list" class="col"></div></div>`);
  await refresh();
  ctx.el.querySelector('#c').addEventListener('change', (e) => { cid = e.target.value; mem.set(cid); refresh(); });
  ctx.el.querySelector('#d').addEventListener('change', (e) => { date = e.target.value || day(); refresh(); });
  ctx.el.querySelector('#list').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    await busy(b, async () => {
      let error;
      if (b.dataset.abs) { const a = abs.find((x) => x.student_id === b.dataset.abs); ({ error } = a ? await db.from('absences').delete().eq('id', a.id) : await db.from('absences').insert({ school_id: schoolId(), class_id: cid, student_id: b.dataset.abs, date, recorded_by: S.user.id })); }
      else if (b.dataset.just) ({ error } = await db.from('absences').update({ justified: true }).eq('id', b.dataset.just));
      if (error) return toast(friendly(error), 'bad');
      await refresh();
    });
  });
}
