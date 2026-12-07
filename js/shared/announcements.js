// Annonces de l'école et des classes.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, empty, skeleton, badge, toast, busy, formData, setFieldError, clearErrors, sheet, confirmBox, dRel } from '../ui.js';
import { friendly } from '../errors.js';
import { top } from '../layout.js';
import { live } from '../live.js';
import { share } from '../share.js';
import { school, origin } from '../auth.js';

const AUD = { all: 'Tout le monde', students: 'Élèves', teachers: 'Professeurs', parents: 'Parents' };

export async function list(ctx) {
  top({ title: 'Annonces' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const canPost = role() === 'school_admin' || role() === 'teacher';
  const load = () => D.q('announces', () => db.from('announcements').select('*, classes(name), author:profiles!announcements_author_profile(full_name, avatar_path)').eq('school_id', schoolId()).order('created_at', { ascending: false }).limit(80));
  let rows; try { rows = await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('megaphone', 'Annonces indisponibles', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  const draw = () => {
    mount(ctx.el.querySelector('#rows'), rows.length ? html`<div class="col">${rows.map((a) => html`<article class="card col" style="gap:0.5rem"><div class="row between wrap"><div class="row">${badge(a.classes?.name || 'Toute l’école', a.class_id ? '' : 'gold')}${badge(AUD[a.audience])}</div>${a.author_id === S.user.id || role() === 'school_admin' ? html`<button class="btn small ghost icon" data-del="${a.id}" aria-label="Supprimer l’annonce">${ic('trash-2')}</button>` : ''}</div>
      <h3>${a.title}</h3><p class="pre">${a.body}</p><div class="row between"><span class="muted small">${a.author?.full_name || ''} · ${dRel(a.created_at)}</span><button class="btn small ghost" data-share="${a.id}" aria-label="Partager">${ic('send')}Partager</button></div></article>`)}</div>` : empty('megaphone', 'Aucune annonce', canPost ? 'Publiez une information pour vos élèves ou votre école.' : 'Les informations de l’école apparaîtront ici.'));
  };
  mount(ctx.el, html`<div class="page narrow"><div class="section-title"><h1>Annonces</h1>${canPost ? html`<button class="btn primary small" id="new">${ic('plus')}Publier</button>` : ''}</div><div id="rows"></div></div>`);
  draw();
  const reload = async () => { try { rows = await load(); draw(); } catch { /* ignoré */ } };
  ctx.el.addEventListener('click', async (e) => {
    const sh = e.target.closest('[data-share]');
    if (sh) { const a = rows.find((x) => x.id === sh.dataset.share); if (a) share({ title: a.title, text: `${school()?.name || 'École'} — ${a.title}\n${a.body.slice(0, 400)}`, url: origin() }); return; }
    const d = e.target.closest('[data-del]'); if (!d) return;
    if (!(await confirmBox({ title: 'Supprimer cette annonce ?', ok: 'Supprimer', danger: true }))) return;
    const { error } = await db.from('announcements').delete().eq('id', d.dataset.del); if (error) return toast(friendly(error), 'bad'); toast('Annonce supprimée.', 'ok'); reload();
  });
  ctx.el.querySelector('#new')?.addEventListener('click', async () => {
    const classes = await D.myClasses(); const admin = role() === 'school_admin';
    const s = sheet(html`<h2>Nouvelle annonce</h2><form class="form" id="f" novalidate>
      <div class="field"><label for="t">Titre</label><input class="input" id="t" name="title" maxlength="140"></div>
      <div class="field"><label for="b">Message</label><textarea class="input" id="b" name="body" rows="5" maxlength="6000"></textarea></div>
      <div class="grid c2"><div class="field"><label for="c">Classe</label><select class="input" id="c" name="cls">${admin ? html`<option value="">Toute l’école</option>` : ''}${classes.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select></div>
        <div class="field"><label for="a">Pour</label><select class="input" id="a" name="audience">${Object.entries(AUD).filter(([k]) => admin || k === 'all' || k === 'students' || k === 'parents').map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></div></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Publier</button></div></form>`);
    const f = s.el.querySelector('#f');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(f); const d = formData(f);
      if (!d.title) return setFieldError(f, 'title', 'Donnez un titre.'); if (!d.body) return setFieldError(f, 'body', 'Écrivez le message.');
      if (!admin && !d.cls) return setFieldError(f, 'cls', 'Choisissez une classe.');
      await busy(f.querySelector('[type=submit]'), async () => {
        const { error } = await db.from('announcements').insert({ school_id: schoolId(), author_id: S.user.id, class_id: d.cls || null, audience: d.audience, title: d.title, body: d.body });
        if (error) return toast(friendly(error), 'bad'); toast('Annonce publiée.', 'ok'); s.close(); reload();
      });
    });
  });
  ctx.onLeave(live('announcements', `school_id=eq.${schoolId()}`, reload, { poll: 45000 }));
}
