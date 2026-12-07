// Espace de l'administration de l'école : tableau de bord, paramètres, statistiques, journal.
import { db } from '../supabase.js';
import { S, school, schoolId, refreshMembers, origin } from '../auth.js';
import { share } from '../share.js';
import { banner } from '../images.js';
import { html, ic, mount, empty, skeleton, avatar, firstName, toast, busy, formData, setFieldError, clearErrors, badge, nf, dRel, size } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { N } from '../notifications.js';
import * as F from '../files.js';

const count = async (table, f = (b) => b) => { const { count: n, error } = await f(db.from(table).select('*', { count: 'exact', head: true }).eq('school_id', schoolId())); if (error) throw error; return n || 0; };

async function numbers() {
  const [students, teachers, parents, classes, pendingMembers, pendingParents, sosOpen] = await Promise.all([
    count('school_members', (b) => b.eq('role', 'student').eq('status', 'active')), count('school_members', (b) => b.eq('role', 'teacher').eq('status', 'active')), count('school_members', (b) => b.eq('role', 'parent').eq('status', 'active')),
    count('classes'), count('school_members', (b) => b.eq('status', 'pending')), count('parent_links', (b) => b.eq('status', 'pending')), count('sos_requests', (b) => b.neq('status', 'resolved')),
  ]);
  return { students, teachers, parents, classes, pendingMembers, pendingParents, sosOpen };
}

export async function dashboard(ctx) {
  top({});
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  let n; try { n = await numbers(); } catch (e) { return mount(ctx.el, html`<div class="page">${empty('circle-alert', 'Chargement impossible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  const sc = school();
  const T = (href, icon, color, label, badgeN) => html`<a class="tile" href="${href}"><span class="icobox ${color}">${ic(icon)}</span>${label}${badgeN ? html`<span class="navbadge">${badgeN}</span>` : ''}</a>`;
  mount(ctx.el, html`<div class="page">
    <section class="row hello" style="gap:0.875rem">${avatar(S.profile, 'l', S.avatar)}<div class="grow"><h1>Bonjour ${firstName(S.profile?.full_name) || ''} !</h1><p class="muted">Administration de ${sc?.name}</p></div><button class="btn small" id="invite">${ic('send')}Inviter</button></section>
    ${banner('ecole_batiment')}
    ${n.pendingMembers || n.pendingParents ? html`<div class="banner">${ic('user-check')}<span class="grow">${n.pendingMembers ? `${n.pendingMembers} inscription${n.pendingMembers > 1 ? 's' : ''} à valider` : ''}${n.pendingMembers && n.pendingParents ? ' · ' : ''}${n.pendingParents ? `${n.pendingParents} lien${n.pendingParents > 1 ? 's' : ''} parent à valider` : ''}</span><a class="btn small primary" href="#/gestion/${n.pendingMembers ? 'membres' : 'parents'}">Traiter</a></div>` : ''}
    <section class="grid c3"><div class="stat"><b>${nf(n.students)}</b><span>Élèves</span></div><div class="stat"><b>${nf(n.teachers)}</b><span>Professeurs</span></div><div class="stat"><b>${nf(n.classes)}</b><span>Classes</span></div></section>
    <div class="tiles">${T('#/gestion/membres', 'users', 'c-em', 'Membres', n.pendingMembers)}${T('#/gestion/classes', 'graduation-cap', 'c-bl', 'Classes')}${T('#/gestion/matieres', 'book', 'c-or', 'Matières')}${T('#/gestion/emploi', 'calendar-days', 'c-vi', 'Emploi du temps')}${T('#/gestion/parents', 'user-check', 'c-tq', 'Parents', n.pendingParents)}${T('#/annonces', 'megaphone', 'c-ro', 'Annonces')}${T('#/bibliotheque', 'library', 'c-bl', 'Bibliothèque')}${T('#/gestion/stats', 'chart-column', 'c-em', 'Statistiques')}${T('#/gestion/ecole', 'settings', 'c-or', 'Paramètres')}${T('#/gestion/journal', 'history', 'c-vi', 'Journal')}${T('#/sos', 'triangle-alert', 'c-ro', 'SOS', 0)}</div></div>`);
  ctx.el.querySelector('#invite')?.addEventListener('click', () => share({ title: sc?.name, text: `Rejoignez ${sc?.name} sur École Intelligente : cours, devoirs, bibliothèque et messages, même depuis la maison.`, url: origin() }));
  if (!n.sosOpen) ctx.el.querySelector('a[href="#/sos"]')?.remove();
}
export const home = dashboard;

export async function settings(ctx) {
  top({ title: 'Paramètres de l’école', back: '/gestion' });
  const sc = school(); const sid = schoolId();
  const logo = sc?.logo_path ? db.storage.from('branding').getPublicUrl(sc.logo_path).data.publicUrl : '';
  mount(ctx.el, html`<div class="page narrow"><form class="card form" id="f" novalidate><h1>Paramètres</h1>
    <div class="row" style="gap:0.875rem">${logo ? html`<img src="${logo}" alt="Logo de l’école" width="64" height="64" style="border-radius:0.875rem;object-fit:cover" data-fb>` : html`<span class="icobox l c-or">${ic('school')}</span>`}<label class="btn small" style="cursor:pointer">${ic('upload')}Changer le logo<input type="file" name="logo" accept="image/png,image/jpeg,image/webp" hidden></label><span id="ln" class="muted small"></span></div>
    <div class="field"><label for="n">Nom de l’établissement</label><input class="input" id="n" name="name" maxlength="120" value="${sc?.name || ''}"></div>
    <div class="grid c2"><div class="field"><label for="c">Ville</label><input class="input" id="c" name="city" maxlength="80" value="${sc?.city || ''}"></div><div class="field"><label for="m">Devise</label><input class="input" id="m" name="motto" maxlength="160" value="${sc?.motto || ''}"></div></div>
    <h3>Messagerie</h3>
    <label class="row" style="gap:0.625rem"><input type="checkbox" name="stu" ${sc?.students_can_message ? 'checked' : ''}> Les élèves peuvent écrire à leurs professeurs</label>
    <label class="row" style="gap:0.625rem"><input type="checkbox" name="par" ${sc?.parents_can_message_teachers ? 'checked' : ''}> Les parents peuvent écrire aux professeurs de leur enfant</label>
    <p class="muted small">Les messages restent toujours limités aux personnes de votre établissement.</p>
    <button class="btn primary" type="submit">Enregistrer</button></form></div>`);
  const f = ctx.el.querySelector('#f');
  f.elements.logo.addEventListener('change', () => { const x = f.elements.logo.files[0]; ctx.el.querySelector('#ln').textContent = x ? `${x.name} (${size(x.size)})` : ''; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (d.name.length < 2) return setFieldError(f, 'name', 'Indiquez le nom de l’établissement.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try {
        const row = { name: d.name, city: d.city, motto: d.motto, students_can_message: d.stu, parents_can_message_teachers: d.par };
        if (d.logo) {
          if (d.logo.size > 1024 * 1024) return setFieldError(f, 'logo', 'Le logo doit faire moins de 1 Mo.');
          const ext = d.logo.type === 'image/png' ? 'png' : d.logo.type === 'image/webp' ? 'webp' : 'jpg';
          const path = `${sid}/logo-${Date.now()}.${ext}`;
          const up = await db.storage.from('branding').upload(path, d.logo, { contentType: d.logo.type, upsert: false }); if (up.error) throw up.error;
          row.logo_path = path;
        }
        const { error } = await db.from('schools').update(row).eq('id', sid); if (error) throw error;
        await refreshMembers(); toast('Paramètres enregistrés.', 'ok'); top({ title: 'Paramètres de l’école', back: '/gestion' });
      } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}

export async function stats(ctx) {
  top({ title: 'Statistiques', back: '/gestion' });
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  try {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const [n, lessons, courses, assigns, subs, sos, sosDone, quizzes, tries, docs] = await Promise.all([numbers(), count('lesson_progress'), count('courses', (b) => b.eq('published', true)), count('assignments'), count('submissions', (b) => b.not('submitted_at', 'is', null)), count('sos_requests', (b) => b.gte('created_at', since)), count('sos_requests', (b) => b.eq('status', 'resolved')), count('quizzes', (b) => b.eq('published', true)), count('quiz_attempts', (b) => b.not('finished_at', 'is', null)), count('resources')]);
    if (!ctx.alive()) return;
    const S1 = (v, l) => html`<div class="stat"><b>${nf(v)}</b><span>${l}</span></div>`;
    mount(ctx.el, html`<div class="page"><h1>Statistiques</h1>
      <h3>Communauté</h3><section class="grid c3">${S1(n.students, 'Élèves actifs')}${S1(n.teachers, 'Professeurs actifs')}${S1(n.parents, 'Parents actifs')}</section>
      <h3>Enseignement</h3><section class="grid c3">${S1(courses, 'Cours publiés')}${S1(lessons, 'Leçons terminées (total)')}${S1(docs, 'Documents en bibliothèque')}</section>
      <h3>Travail des élèves</h3><section class="grid c3">${S1(assigns, 'Devoirs et évaluations')}${S1(subs, 'Travaux remis')}${S1(tries, 'Quiz passés')}</section>
      <h3>Aide aux élèves (SOS)</h3><section class="grid c3">${S1(sos, 'Demandes sur 30 jours')}${S1(sosDone, 'Résolues (total)')}${S1(n.sosOpen, 'Ouvertes maintenant')}</section></div>`);
  } catch (e) { mount(ctx.el, html`<div class="page">${empty('chart-column', 'Statistiques indisponibles', friendly(e))}</div>`); }
}

export async function journal(ctx) {
  top({ title: 'Journal', back: '/gestion' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  const { data, error } = await db.from('audit_logs').select('*').eq('school_id', schoolId()).order('created_at', { ascending: false }).limit(150);
  if (!ctx.alive()) return;
  if (error) return mount(ctx.el, html`<div class="page narrow">${empty('history', 'Journal indisponible', friendly(error))}</div>`);
  const names = await names_(data.flatMap((r) => [r.actor_id, r.entity === 'membre' ? r.entity_id : null]).filter(Boolean));
  mount(ctx.el, html`<div class="page narrow"><h1>Journal des actions</h1><p class="muted">Les modifications importantes de votre établissement, de la plus récente à la plus ancienne.</p>
    ${data.length ? html`<div class="card"><div class="list">${data.map((r) => html`<div class="item"><span class="icobox s c-bl">${ic('history')}</span><span class="grow"><strong>${(r.action || '').replace(/^./, (c) => c.toUpperCase())} — ${r.entity}</strong><span>${names.get(r.actor_id) || 'Système'}${r.entity_id && names.get(r.entity_id) ? ` → ${names.get(r.entity_id)}` : ''}${r.details && Object.keys(r.details).length ? ` · ${Object.entries(r.details).map(([k, v]) => `${k} : ${v}`).join(', ')}` : ''}</span></span><span class="muted small">${dRel(r.created_at)}</span></div>`)}</div></div>` : empty('history', 'Journal vide', 'Les actions apparaîtront ici.')}</div>`);
}
async function names_(ids) {
  const u = [...new Set(ids)]; const map = new Map(); if (!u.length) return map;
  const { data } = await db.from('profiles').select('id, full_name').in('id', u.slice(0, 100)); (data || []).forEach((p) => map.set(p.id, p.full_name)); return map;
}
export { N, badge, F };
