// Gestion des membres (validation des inscriptions, affectations) et des liens parents-enfants.
import { db } from '../supabase.js';
import { S, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, empty, skeleton, avatar, badge, toast, busy, sheet, confirmBox, debounce, dRel } from '../ui.js';
import { friendly } from '../errors.js';
import { roleLabel } from '../permissions.js';
import { top } from '../layout.js';
import { live } from '../live.js';

const STATUS = { pending: ['À valider', 'warn'], active: ['Actif', 'ok'], suspended: ['Suspendu', 'bad'] };

export async function members(ctx) {
  const founderId = S.current?.schools?.created_by; const founder = founderId === S.user.id;
  top({ title: 'Membres', back: '/gestion' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  let rows = []; let codes = new Map(); let f = { tab: 'pending', term: '' };
  const load = async () => {
    const [m, c] = await Promise.all([
      db.from('school_members').select('*, profiles(full_name, avatar_path, phone)').eq('school_id', schoolId()).order('created_at', { ascending: false }).limit(1000),
      db.from('student_codes').select('student_id, code').eq('school_id', schoolId()),
    ]);
    if (m.error) throw m.error; rows = m.data; codes = new Map((c.data || []).map((x) => [x.student_id, x.code]));
  };
  try { await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('users', 'Membres indisponibles', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  if (!rows.some((r) => r.status === 'pending')) f.tab = 'all';
  const draw = () => {
    let list = rows;
    if (f.tab === 'pending') list = list.filter((r) => r.status === 'pending'); else if (f.tab === 'suspended') list = list.filter((r) => r.status === 'suspended'); else if (f.tab !== 'all') list = list.filter((r) => r.role === f.tab && r.status !== 'pending');
    if (f.term) list = list.filter((r) => (r.profiles?.full_name || '').toLowerCase().includes(f.term) || (r.email || '').toLowerCase().includes(f.term));
    const nPend = rows.filter((r) => r.status === 'pending').length;
    mount(ctx.el.querySelector('#rows'), list.length ? html`${f.tab === 'pending' && list.length > 1 ? html`<button class="btn primary block" id="all">${ic('check-check')}Tout accepter (${list.length})</button>` : ''}<div class="card"><div class="list">${list.map((r) => html`<div class="item" style="flex-wrap:wrap" data-id="${r.id}">${avatar(r.profiles, '')}<span class="grow"><strong>${r.profiles?.full_name || 'Sans nom'}</strong><span>${roleLabel(r.role)}${r.user_id === founderId ? ' · Fondateur' : ''}${r.email ? ` · ${r.email}` : ''}${r.profiles?.phone ? ` · ${r.profiles.phone}` : ''}${r.role === 'student' && codes.get(r.user_id) ? ` · code ${codes.get(r.user_id)}` : ''}</span>${r.note ? html`<span class="clamp2">« ${r.note} »</span>` : ''}</span>${badge(STATUS[r.status][0], STATUS[r.status][1])}
      ${r.role === 'school_admin' ? (founder && r.user_id !== S.user.id ? html`<div class="row wrap" style="flex-basis:100%;justify-content:flex-end"><button class="btn small" data-act="demote">Retirer l’accès administrateur</button></div>` : '') : html`<div class="row wrap" style="flex-basis:100%;justify-content:flex-end">${founder && r.role === 'teacher' && r.status === 'active' ? html`<button class="btn small" data-act="promote">${ic('shield')}Nommer administrateur</button>` : ''}${r.status === 'pending' ? html`<button class="btn small primary" data-act="ok">${ic('check')}Accepter</button><button class="btn small outline-danger" data-act="no">Refuser</button>` : ''}
        ${r.status === 'active' && (r.role === 'student' || r.role === 'teacher') ? html`<button class="btn small" data-act="assign">${ic('graduation-cap')}${r.role === 'student' ? 'Classe' : 'Classes et matières'}</button>` : ''}
        ${r.status === 'active' ? html`<button class="btn small" data-act="stop">Suspendre</button>` : ''}${r.status === 'suspended' ? html`<button class="btn small" data-act="ok">Réactiver</button>` : ''}</div>`}</div>`)}</div></div>`
      : empty('users', f.tab === 'pending' ? 'Aucune inscription en attente' : 'Aucun membre', f.tab === 'pending' ? 'Les nouvelles demandes apparaîtront ici.' : 'Aucun résultat.'));
    ctx.el.querySelectorAll('[data-tab]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.tab === f.tab)); if (b.dataset.tab === 'pending') b.querySelector('.n').textContent = nPend ? ` ${nPend}` : ''; });
  };
  mount(ctx.el, html`<div class="page narrow"><h1>Membres</h1><p class="muted">Élèves et parents entrent directement. Validez ici les professeurs d’un clic.</p>
    ${founder ? html`<button class="btn small" id="addadmin">${ic('shield')}Ajouter un administrateur</button>` : html`<p class="muted small">Seul le fondateur de l’école peut nommer des administrateurs.</p>`}
    <div class="input-icon">${ic('search')}<input class="input" id="s" type="search" placeholder="Rechercher un nom ou un e-mail…" aria-label="Rechercher un membre"></div>
    <div class="chips">${[['pending', 'À valider'], ['all', 'Tous'], ['student', 'Élèves'], ['teacher', 'Professeurs'], ['parent', 'Parents'], ['school_admin', 'Administrateurs'], ['suspended', 'Suspendus']].map(([k, l]) => html`<button class="chip" data-tab="${k}">${l}<span class="n"></span></button>`)}</div><div id="rows"></div></div>`);
  draw();
  const reload = async () => { try { await load(); draw(); } catch { /* ignoré */ } };
  ctx.el.querySelector('#s').addEventListener('input', debounce((e) => { f.term = e.target.value.trim().toLowerCase(); draw(); }, 150));
  ctx.el.querySelector('.chips').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { f.tab = b.dataset.tab; draw(); } });
  ctx.el.querySelector('#rows').addEventListener('click', async (e) => {
    const all = e.target.closest('#all');
    if (all) return busy(all, async () => {
      const { error } = await db.from('school_members').update({ status: 'active' }).eq('school_id', schoolId()).eq('status', 'pending');
      if (error) return toast(friendly(error), 'bad'); toast('Tout le monde est accepté.', 'ok'); reload();
    });
    const b = e.target.closest('[data-act]'); if (!b) return; const r = rows.find((x) => x.id === b.closest('[data-id]').dataset.id); const act = b.dataset.act;
    if (act === 'assign') return assign(r);
    if (act === 'promote' || act === 'demote') {
      const up = act === 'promote'; const nm = r.profiles?.full_name || 'Cette personne';
      if (!(await confirmBox({ title: up ? 'Nommer administrateur ?' : 'Retirer l’accès administrateur ?', text: up ? `${nm} pourra gérer toute l’école : membres, classes, annonces et paramètres.` : `${nm} redeviendra simple professeur.`, ok: up ? 'Nommer' : 'Retirer', danger: !up }))) return;
      return busy(b, async () => { const { error } = await db.rpc('set_member_role', { member: r.id, new_role: up ? 'school_admin' : 'teacher' }); if (error) return toast(friendly(error), 'bad'); toast(up ? 'Administrateur nommé.' : 'Accès administrateur retiré.', 'ok'); reload(); });
    }
    if (act === 'no' && !(await confirmBox({ title: 'Refuser cette inscription ?', text: `${r.profiles?.full_name || 'Cette personne'} devra refaire sa demande.`, ok: 'Refuser', danger: true }))) return;
    if (act === 'stop' && !(await confirmBox({ title: 'Suspendre ce compte ?', text: 'La personne ne pourra plus accéder à l’établissement. Ses données sont conservées.', ok: 'Suspendre', danger: true }))) return;
    await busy(b, async () => {
      const { error } = act === 'no' ? await db.from('school_members').delete().eq('id', r.id) : await db.from('school_members').update({ status: act === 'stop' ? 'suspended' : 'active' }).eq('id', r.id);
      if (error) return toast(friendly(error), 'bad'); toast(act === 'ok' ? 'Compte activé.' : act === 'no' ? 'Demande refusée.' : 'Compte suspendu.', 'ok'); reload();
    });
  });
  ctx.el.querySelector('#addadmin')?.addEventListener('click', () => {
    const s = sheet(html`<h2>Ajouter un administrateur</h2><p class="muted small">La personne doit déjà avoir un compte (l’inscription prend une minute). Saisissez l’adresse e-mail de son compte : elle gérera l’école avec vous.</p>
      <form class="form" id="fa" novalidate><div class="field"><label for="ae">Adresse e-mail</label><input class="input" id="ae" name="email" type="email" autocomplete="off" inputmode="email" required></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Ajouter</button></div></form>`);
    s.el.querySelector('#fa').addEventListener('submit', async (e) => {
      e.preventDefault(); const email = e.target.elements.email.value.trim(); if (!email) return;
      await busy(e.target.querySelector('[type=submit]'), async () => {
        const { error } = await db.rpc('add_school_admin', { school: schoolId(), admin_email: email });
        if (error) return toast(friendly(error), 'bad'); toast('Administrateur ajouté.', 'ok'); s.close(); reload();
      });
    });
  });
  ctx.onLeave(live('school_members', `school_id=eq.${schoolId()}`, reload, { poll: 30000 }));
}

async function assign(r) {
  const [classes, subjects] = await Promise.all([D.classes(), D.subjects()]);
  const isStu = r.role === 'student';
  const s = sheet(html`<h2>${r.profiles?.full_name}</h2><div id="cur" class="col"></div><form class="form" id="f"><h3>Ajouter</h3>
    <div class="field"><label for="c">Classe</label><select class="input" id="c" name="c">${classes.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select></div>
    ${isStu ? '' : html`<div class="field"><label for="m">Matière</label><select class="input" id="m" name="m">${subjects.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></div>`}
    ${!classes.length || (!isStu && !subjects.length) ? html`<p class="muted small">Créez d’abord des classes${isStu ? '' : ' et des matières'} dans la gestion de l’école.</p>` : ''}
    <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Fermer</button><button class="btn primary" type="submit">Ajouter</button></div></form>`);
  const draw = async () => {
    const { data, error } = isStu ? await db.from('class_members').select('class_id, classes(name)').eq('student_id', r.user_id).eq('school_id', schoolId()) : await db.from('teacher_assignments').select('id, classes(name), subjects(name)').eq('teacher_id', r.user_id).eq('school_id', schoolId());
    if (error) return toast(friendly(error), 'bad');
    mount(s.el.querySelector('#cur'), data.length ? html`${data.map((x) => html`<div class="row card flat"><span class="grow">${isStu ? x.classes?.name : `${x.subjects?.name} — ${x.classes?.name}`}</span><button class="btn small ghost icon" data-rm="${isStu ? x.class_id : x.id}" aria-label="Retirer">${ic('x')}</button></div>`)}` : html`<p class="muted">${isStu ? 'Aucune classe pour l’instant.' : 'Aucune attribution pour l’instant.'}</p>`);
  };
  await draw();
  s.el.querySelector('#cur').addEventListener('click', async (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; const { error } = isStu ? await db.from('class_members').delete().eq('student_id', r.user_id).eq('class_id', b.dataset.rm) : await db.from('teacher_assignments').delete().eq('id', b.dataset.rm); if (error) return toast(friendly(error), 'bad'); D.teacherLinks && (await import('../offline.js')).forget(`${schoolId()}:${S.user.id}:links`); draw(); });
  s.el.querySelector('#f').addEventListener('submit', async (e) => {
    e.preventDefault(); const c = e.target.elements.c.value; if (!c) return;
    await busy(e.target.querySelector('[type=submit]'), async () => {
      const { error } = isStu ? await db.from('class_members').insert({ school_id: schoolId(), class_id: c, student_id: r.user_id }) : await db.from('teacher_assignments').insert({ school_id: schoolId(), class_id: c, subject_id: e.target.elements.m.value, teacher_id: r.user_id });
      if (error) return toast(friendly(error), 'bad'); toast('Ajouté.', 'ok'); draw();
    });
  });
}

export async function parents(ctx) {
  top({ title: 'Parents et enfants', back: '/gestion' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  let links = [];
  const load = async () => { const { data, error } = await db.from('parent_links').select('id, status, created_at, parent:profiles!parent_links_parent_profile(full_name, avatar_path), student:profiles!parent_links_student_profile(full_name, avatar_path)').eq('school_id', schoolId()).order('status').order('created_at', { ascending: false }); if (error) throw error; links = data; };
  try { await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('users', 'Liens indisponibles', friendly(e))}</div>`); }
  if (!ctx.alive()) return;
  const draw = () => mount(ctx.el.querySelector('#rows'), links.length ? html`<div class="card"><div class="list">${links.map((l) => html`<div class="item" style="flex-wrap:wrap" data-id="${l.id}"><span class="icobox s c-tq">${ic('users')}</span><span class="grow"><strong>${l.parent?.full_name || 'Parent'} → ${l.student?.full_name || 'Élève'}</strong><span>Demandé ${dRel(l.created_at)}</span></span>${badge(l.status === 'active' ? 'Validé' : 'À valider', l.status === 'active' ? 'ok' : 'warn')}
    <div class="row wrap" style="flex-basis:100%;justify-content:flex-end">${l.status === 'pending' ? html`<button class="btn small primary" data-act="ok">${ic('check')}Valider</button>` : ''}<button class="btn small outline-danger" data-act="rm">${l.status === 'pending' ? 'Refuser' : 'Retirer le lien'}</button></div></div>`)}</div></div>` : empty('users', 'Aucun lien parent-enfant', 'Les parents demandent le lien avec le code de leur enfant. Vous pouvez aussi créer un lien vous-même.'));
  mount(ctx.el, html`<div class="page narrow"><div class="section-title"><h1>Parents et enfants</h1><button class="btn primary small" id="new">${ic('plus')}Créer un lien</button></div><p class="muted">Un parent ne voit que les enfants que vous avez validés.</p><div id="rows"></div></div>`);
  draw();
  const reload = async () => { try { await load(); draw(); } catch { /* ignoré */ } };
  ctx.el.querySelector('#rows').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return; const id = b.closest('[data-id]').dataset.id;
    if (b.dataset.act === 'rm' && !(await confirmBox({ title: 'Retirer ce lien ?', text: 'Le parent ne verra plus les résultats de cet élève.', ok: 'Retirer', danger: true }))) return;
    await busy(b, async () => { const { error } = b.dataset.act === 'ok' ? await db.from('parent_links').update({ status: 'active' }).eq('id', id) : await db.from('parent_links').delete().eq('id', id); if (error) return toast(friendly(error), 'bad'); toast('Fait.', 'ok'); reload(); });
  });
  ctx.el.querySelector('#new').addEventListener('click', async () => {
    const { data } = await db.from('school_members').select('user_id, role, profiles(full_name, avatar_path)').eq('school_id', schoolId()).eq('status', 'active').in('role', ['parent', 'student']);
    const ps = (data || []).filter((x) => x.role === 'parent'); const ss = (data || []).filter((x) => x.role === 'student');
    const s = sheet(html`<h2>Créer un lien</h2><form class="form" id="f">${!ps.length || !ss.length ? html`<p class="muted">Il faut au moins un parent et un élève actifs.</p>` : ''}
      <div class="field"><label for="p">Parent</label><select class="input" id="p" name="p">${ps.map((x) => html`<option value="${x.user_id}">${x.profiles?.full_name}</option>`)}</select></div>
      <div class="field"><label for="e">Élève</label><select class="input" id="e" name="e">${ss.map((x) => html`<option value="${x.user_id}">${x.profiles?.full_name}</option>`)}</select></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit" ${!ps.length || !ss.length ? 'disabled' : ''}>Créer</button></div></form>`);
    s.el.querySelector('#f').addEventListener('submit', async (e) => { e.preventDefault(); await busy(e.target.querySelector('[type=submit]'), async () => { const { error } = await db.from('parent_links').insert({ school_id: schoolId(), parent_id: e.target.elements.p.value, student_id: e.target.elements.e.value, status: 'active' }); if (error) return toast(friendly(error), 'bad'); toast('Lien créé.', 'ok'); s.close(); reload(); }); });
  });
  ctx.onLeave(live('parent_links', `school_id=eq.${schoolId()}`, reload, { poll: 30000 }));
}
