// Espace parent : enfants rattachés, résultats, annonces. Un parent ne voit que ses propres enfants.
import { db, rpc } from '../supabase.js';
import { S, school, schoolId } from '../auth.js';
import * as D from '../data.js';
import { banner } from '../images.js';
import { html, ic, mount, empty, skeleton, avatar, firstName, dRel, badge, toast, busy, formData, setFieldError, clearErrors } from '../ui.js';
import { friendly } from '../errors.js';
import { canMessage } from '../permissions.js';

async function load() {
  const links = await D.q('p-links', () => db.from('parent_links').select('id, status, student_id, student:profiles!parent_links_student_profile(full_name, avatar_path)').eq('parent_id', S.user.id).eq('school_id', schoolId()));
  const act = links.filter((l) => l.status === 'active');
  const [classes, ann] = await Promise.all([
    act.length ? D.q('p-classes', () => db.from('class_members').select('student_id, classes(name)').in('student_id', act.map((l) => l.student_id))) : [],
    D.q('p-ann', () => db.from('announcements').select('id, title, body, created_at, classes(name)').eq('school_id', schoolId()).order('created_at', { ascending: false }).limit(4)),
  ]);
  return { links, classes, ann };
}

export async function dashboard(ctx) {
  mount(ctx.el, html`<div class="page narrow">${skeleton(4)}</div>`);
  let d; try { d = await load(); } catch (e) { return mount(ctx.el, html`<div class="page narrow">${empty('circle-alert', 'Chargement impossible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  const draw = () => {
    const act = d.links.filter((l) => l.status === 'active'); const pend = d.links.filter((l) => l.status === 'pending');
    mount(ctx.el, html`<div class="page narrow">
      <section class="row hello" style="gap:0.875rem">${avatar(S.profile, 'l', S.avatar)}<div class="grow"><h1>Bonjour ${firstName(S.profile?.full_name) || ''} !</h1><p class="muted">Espace parent · ${school()?.name}</p></div></section>
    ${banner('etude_maison')}
      <section class="col"><h2 style="font-size:1.1rem">Mes enfants</h2>
        ${act.length ? act.map((l) => html`<div class="card col"><div class="row" style="gap:0.75rem">${avatar(l.student, '')}<div class="grow"><strong>${l.student?.full_name || 'Élève'}</strong><div class="muted small">${d.classes.filter((c) => c.student_id === l.student_id).map((c) => c.classes?.name).join(', ') || 'Classe non renseignée'}</div></div></div>
          <div class="row wrap"><a class="btn small primary" href="#/suivi/${l.student_id}">${ic('chart-column')}Résultats et absences</a><a class="btn small" href="#/emploi-du-temps">${ic('calendar-days')}Emploi du temps</a>${canMessage() ? html`<a class="btn small" href="#/messages/nouveau">${ic('message-circle')}Écrire à l’école</a>` : ''}</div></div>`)
          : empty('users', 'Aucun enfant rattaché', 'Ajoutez votre enfant avec son code élève (à demander à l’enfant ou à l’école). L’administration validera le lien.')}
        ${pend.map((l) => html`<div class="card row" style="gap:0.75rem;border-style:dashed">${avatar(l.student, '')}<div class="grow"><strong>${l.student?.full_name || 'Élève'}</strong><div class="muted small">En attente de validation par l’école</div></div><button class="btn small ghost icon" data-cancel="${l.id}" aria-label="Annuler la demande">${ic('x')}</button></div>`)}</section>
      <section class="card col"><h3>Ajouter un enfant</h3><form class="form" id="f" novalidate><div class="field"><label for="c">Code élève</label><input class="input" id="c" name="code" maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="Ex. : 7F3A9C21BD"></div><button class="btn primary block" type="submit">${ic('user-plus')}Envoyer la demande</button></form></section>
      <section class="card"><div class="section-title"><h3>Annonces de l’école</h3><a class="small" href="#/annonces">Tout voir</a></div>${d.ann.length ? html`<div class="list">${d.ann.map((a) => html`<a class="item" href="#/annonces"><span class="icobox s c-or">${ic('megaphone')}</span><span class="grow"><strong>${a.title}</strong><span class="clamp2">${a.body}</span><span>${dRel(a.created_at)}</span></span></a>`)}</div>` : html`<p class="muted" style="padding:0.625rem 0">Aucune annonce.</p>`}</section></div>`);
    const f = ctx.el.querySelector('#f');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(f); const { code } = formData(f);
      if (code.length < 4) return setFieldError(f, 'code', 'Saisissez le code de l’élève.');
      await busy(f.querySelector('[type=submit]'), async () => { try { await rpc('request_parent_link', { school: schoolId(), student_code: code }); toast('Demande envoyée à l’école.', 'ok'); d = await load(); draw(); } catch (err) { toast(friendly(err), 'bad'); } });
    });
    ctx.el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => { const { error } = await db.from('parent_links').delete().eq('id', b.dataset.cancel); if (error) return toast(friendly(error), 'bad'); d = await load(); draw(); }));
  };
  draw();
}
export { badge };
