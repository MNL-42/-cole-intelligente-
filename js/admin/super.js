// Super administration : accès strictement réservé aux administrateurs de la plateforme (vérifié par la base de données).
import { db, rpc } from '../supabase.js';
import { html, ic, mount, empty, skeleton, badge, toast, busy, formData, setFieldError, clearErrors, sheet, confirmBox, nf, dRel, dDate } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { live } from '../live.js';

const ST = { pending: ['À valider', 'warn'], active: ['Active', 'ok'], suspended: ['Suspendue', 'bad'] };

export async function home(ctx) {
  top({});
  mount(ctx.el, html`<div class="page">${skeleton(4)}</div>`);
  let o; const load = async () => { o = await rpc('super_overview'); };
  try { await load(); } catch (e) { return mount(ctx.el, html`<div class="page">${empty('lock', 'Accès réservé', friendly(e))}</div>`); }
  if (!ctx.alive()) return;
  let tab = o.schools.some((s) => s.status === 'pending') ? 'pending' : 'all';
  const draw = () => {
    const list = o.schools.filter((s) => tab === 'all' || s.status === tab);
    const n = (s) => o.schools.filter((x) => x.status === s).length;
    mount(ctx.el.querySelector('#rows'), list.length ? html`<div class="grid auto">${list.map((s) => html`<a class="card link col" href="#/super/ecole/${s.id}" style="gap:0.375rem"><div class="row between"><strong class="clamp2">${s.name}</strong>${badge(ST[s.status][0], ST[s.status][1])}</div><span class="muted small">${s.city || 'Ville non précisée'} · créée ${dDate(s.created_at)}</span><span class="small">${ic('users')} ${nf(s.students)} élèves · ${nf(s.teachers)} professeurs</span><span class="small muted">${s.admins.length ? `Direction : ${s.admins.map((a) => a.name || a.email || '—').join(', ')}` : 'Aucun responsable'}</span></a>`)}</div>` : empty('school', 'Aucun établissement ici', 'Créez un établissement ou attendez les demandes.'));
    ctx.el.querySelectorAll('[data-tab]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); const c = b.querySelector('.n'); if (c && b.dataset.tab !== 'all') c.textContent = n(b.dataset.tab) ? ` ${n(b.dataset.tab)}` : ''; });
  };
  mount(ctx.el, html`<div class="page"><div class="section-title"><h1>Établissements</h1><button class="btn primary small" id="new">${ic('plus')}Nouvel établissement</button></div>
    <section class="grid c3"><div class="stat"><b>${nf(o.schools.length)}</b><span>Établissements</span></div><div class="stat"><b>${nf(o.accounts)}</b><span>Comptes</span></div><div class="stat"><b>${nf(o.schools.reduce((a, s) => a + s.students, 0))}</b><span>Élèves actifs</span></div></section>
    <div class="chips">${[['all', 'Tous'], ['pending', 'À valider'], ['active', 'Actifs'], ['suspended', 'Suspendus']].map(([k, l]) => html`<button class="chip" data-tab="${k}">${l}<span class="n"></span></button>`)}</div><div id="rows"></div></div>`);
  draw();
  ctx.el.querySelector('.chips').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; draw(); } });
  ctx.el.querySelector('#new').addEventListener('click', () => {
    const s = sheet(html`<h2>Nouvel établissement</h2><form class="form" id="f" novalidate>
      <div class="field"><label for="n">Nom</label><input class="input" id="n" name="name" maxlength="120"></div><div class="field"><label for="c">Ville</label><input class="input" id="c" name="city" maxlength="80"></div>
      <div class="field"><label for="e">E-mail du responsable (facultatif)</label><input class="input" id="e" name="email" type="email" inputmode="email" placeholder="Son compte doit déjà exister"></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Créer</button></div></form>`);
    const f = s.el.querySelector('#f');
    f.addEventListener('submit', async (e) => { e.preventDefault(); clearErrors(f); const d = formData(f); if (d.name.length < 2) return setFieldError(f, 'name', 'Indiquez le nom de l’établissement.');
      await busy(f.querySelector('[type=submit]'), async () => { try {
        const { data, error } = await db.from('schools').insert({ name: d.name, city: d.city, status: 'active' }).select('id').single(); if (error) throw error;
        if (d.email) { try { await rpc('super_set_admin', { school: data.id, admin_email: d.email }); } catch (err) { toast(`Établissement créé, mais : ${friendly(err)}`, 'bad'); } }
        toast('Établissement créé.', 'ok'); s.close(); await load(); draw();
      } catch (err) { toast(friendly(err), 'bad'); } }); });
  });
  ctx.onLeave(live('schools', null, async () => { try { await load(); draw(); } catch { /* ignoré */ } }, { poll: 30000 }));
}

export async function school(ctx) {
  top({ title: 'Établissement', back: '/super' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const id = ctx.params.id; let s;
  const load = async () => { const o = await rpc('super_overview'); s = o.schools.find((x) => x.id === id); };
  try { await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('lock', 'Accès réservé', friendly(e))}</div>`); }
  if (!ctx.alive()) return; if (!s) return mount(ctx.el, html`<div class="page narrow">${empty('school', 'Établissement introuvable', '', html`<a class="btn" href="#/super">Retour</a>`)}</div>`);
  const draw = () => {
    mount(ctx.el, html`<div class="page narrow"><section class="card col"><div class="row between"><h1>${s.name}</h1>${badge(ST[s.status][0], ST[s.status][1])}</div><p class="muted">${s.city || 'Ville non précisée'} · créée ${dDate(s.created_at)}</p>
      <section class="grid c2"><div class="stat"><b>${nf(s.students)}</b><span>Élèves actifs</span></div><div class="stat"><b>${nf(s.teachers)}</b><span>Professeurs actifs</span></div></section>
      <div class="row wrap">${s.status !== 'active' ? html`<button class="btn primary" data-st="active">${ic('check')}${s.status === 'pending' ? 'Valider l’établissement' : 'Réactiver'}</button>` : ''}${s.status === 'active' ? html`<button class="btn outline-danger" data-st="suspended">${ic('ban')}Suspendre</button>` : ''}</div>
      <p class="muted small">Seules les statistiques de l’établissement sont visibles ici : les données privées des élèves restent protégées.</p></section>
      <section class="card col"><h3>Responsables</h3>${s.admins.length ? html`<div class="list">${s.admins.map((a) => html`<div class="item"><span class="icobox s c-bl">${ic('user')}</span><span class="grow"><strong>${a.name || 'Sans nom'}</strong><span>${a.email || ''}</span></span>${badge(a.status === 'active' ? 'Actif' : 'En attente', a.status === 'active' ? 'ok' : 'warn')}</div>`)}</div>` : html`<p class="muted">Aucun responsable pour le moment.</p>`}
        <form class="form" id="f" novalidate><div class="field"><label for="e">Nommer un responsable (e-mail de son compte)</label><input class="input" id="e" name="email" type="email" inputmode="email" required></div><button class="btn" type="submit">${ic('user-plus')}Nommer responsable</button></form></section></div>`);
    ctx.el.querySelector('#f').addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target; clearErrors(f); const email = f.elements.email.value.trim(); if (!email) return setFieldError(f, 'email', 'Saisissez une adresse e-mail.');
      await busy(f.querySelector('[type=submit]'), async () => { try { await rpc('super_set_admin', { school: id, admin_email: email }); toast('Responsable nommé.', 'ok'); await load(); draw(); } catch (err) { toast(friendly(err), 'bad'); } }); });
    ctx.el.querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', async () => {
      const to = b.dataset.st; if (to === 'suspended' && !(await confirmBox({ title: 'Suspendre cet établissement ?', text: 'Plus personne n’y aura accès tant qu’il est suspendu.', ok: 'Suspendre', danger: true }))) return;
      await busy(b, async () => { const { error } = await db.from('schools').update({ status: to }).eq('id', id); if (error) return toast(friendly(error), 'bad'); toast('Statut mis à jour.', 'ok'); await load(); draw(); });
    }));
  };
  draw();
}

export async function journal(ctx) {
  top({ title: 'Journal', back: '/super' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  const [logs, sch] = await Promise.all([db.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200), db.from('schools').select('id, name')]);
  if (!ctx.alive()) return; if (logs.error) return mount(ctx.el, html`<div class="page narrow">${empty('history', 'Journal indisponible', friendly(logs.error))}</div>`);
  const names = new Map((sch.data || []).map((x) => [x.id, x.name]));
  mount(ctx.el, html`<div class="page narrow"><h1>Journal de la plateforme</h1>${logs.data.length ? html`<div class="card"><div class="list">${logs.data.map((r) => html`<div class="item"><span class="icobox s c-bl">${ic('history')}</span><span class="grow"><strong>${(r.action || '').replace(/^./, (c) => c.toUpperCase())} — ${r.entity}</strong><span>${names.get(r.school_id) || 'Plateforme'}</span></span><span class="muted small">${dRel(r.created_at)}</span></div>`)}</div></div>` : empty('history', 'Journal vide', 'Les actions apparaîtront ici.')}</div>`);
}
