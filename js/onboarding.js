// Écrans publics : bienvenue, connexion, inscription, choix de l'établissement, attente de validation.
import * as A from './auth.js';
import { S, store } from './auth.js';
import { flag, html, ic, mount, busy, formData, setFieldError, clearErrors, toast, badge, raw, empty, confirmBox, dRel } from './ui.js';
import { friendly } from './errors.js';
import { go, query } from './router.js';
import { photo, credit, banner } from './images.js';
import { roleLabel } from './permissions.js';
import { live } from './live.js';

const brand = (sub = 'Plateforme éducative multi-établissements') => html`<div class="brand"><img src="assets/icons/logo.svg" alt="" width="76" height="76"><h1>École <b>Intelligente</b></h1><p>${flag()} ${sub}</p></div>`;
const wrap = (inner) => html`<main class="auth"><div class="auth-card">${inner}</div></main>`;

function pwField(name = 'password', label = 'Mot de passe', auto = 'current-password') {
  return html`<div class="field"><label for="${name}">${label}</label><div class="input-icon">${ic('lock')}<input class="input" id="${name}" name="${name}" type="password" autocomplete="${auto}" required minlength="8" style="padding-right:3rem"><button type="button" class="btn ghost icon small eye" data-eye aria-label="Afficher le mot de passe">${ic('eye')}</button></div></div>`;
}
function bindEye(root) {
  root.querySelectorAll('[data-eye]').forEach((b) => b.addEventListener('click', () => {
    const i = b.parentElement.querySelector('input'); const show = i.type === 'password';
    i.type = show ? 'text' : 'password'; b.innerHTML = String(ic(show ? 'eye-off' : 'eye')); b.setAttribute('aria-label', show ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
  }));
}
const email_ok = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

// ---------- Bienvenue ----------
export function welcome(ctx) {
  store.set('ei.vu', '1');
  mount(ctx.el, wrap(html`
    ${brand()}
    <div class="hero-photo">${photo('accueil_eleves', { w: 720, eager: true })}<div class="cap">Apprendre • Réviser • Communiquer • Réussir</div></div>
    <p class="center muted">Vos cours, la bibliothèque de l’école, vos devoirs et vos professeurs, même depuis la maison.</p>
    <a class="btn primary block" href="#/connexion">Se connecter</a>
    <a class="btn block" href="#/inscription">Créer un compte</a>
    <p class="slogan">${flag()} <b>Une école plus proche de vous, partout en RDC.</b> ${flag()}</p>
    <p class="small muted center">${credit('accueil_eleves')}</p>`));
}

// ---------- Connexion ----------
export async function login(ctx) {
  mount(ctx.el, wrap(html`
    ${brand()}
    <div class="hero-photo" style="aspect-ratio:21/9">${photo('ecole_batiment', { w: 640, ratio: 21 / 9 })}</div>
    <form class="form card" id="f" novalidate>
      <div class="field"><label for="email">Adresse e-mail</label><div class="input-icon">${ic('mail')}<input class="input" id="email" name="email" type="email" autocomplete="email" inputmode="email" required></div></div>
      ${pwField()}
      <button class="btn primary block" type="submit">Se connecter</button>
      <a class="small center" href="#/mot-de-passe">Mot de passe oublié ?</a>
    </form>
    <p class="center muted">Pas encore de compte ? <a href="#/inscription"><b>S’inscrire</b></a></p>
    <p class="slogan"><b>Une école plus proche de vous, partout en RDC.</b></p>`));
  const f = ctx.el.querySelector('#f'); bindEye(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f);
    const d = formData(f);
    if (!email_ok(d.email)) return setFieldError(f, 'email', 'Saisissez une adresse e-mail valide.');
    if (!d.password) return setFieldError(f, 'password', 'Saisissez votre mot de passe.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try {
        await A.signIn(d.email, d.password);
      } catch (err) {
        if (/not confirmed/i.test(err.message || '')) { go(`/verifier-email?e=${encodeURIComponent(d.email)}`); return; }
        toast(friendly(err), 'bad');
      }
    });
  });
}

async function fillSchools(select, selected, placeholder) {
  try {
    const list = await A.listSchools();
    select.innerHTML = String(html`<option value="">${placeholder}</option>${list.map((s) => html`<option value="${s.id}" ${s.id === selected ? raw('selected') : ''}>${s.name}${s.city ? ` — ${s.city}` : ''}</option>`)}`);
    select.dataset.count = list.length;
    select.dispatchEvent(new Event('schools'));
  } catch {
    select.innerHTML = String(html`<option value="">Établissements indisponibles pour le moment</option>`);
  }
}

// ---------- Inscription ----------
export async function signup(ctx) {
  const roles = [['student', 'Élève', 'graduation-cap'], ['teacher', 'Professeur', 'pen-line'], ['parent', 'Parent', 'users'], ['school_admin', 'Direction', 'landmark']];
  mount(ctx.el, wrap(html`
    ${brand('Créer votre compte')}
    ${banner('classe_souriante')}
    <form class="form card" id="f" novalidate>
      <div class="field"><label for="nom">Nom complet</label><div class="input-icon">${ic('user')}<input class="input" id="nom" name="nom" autocomplete="name" required maxlength="80"></div></div>
      <div class="field"><label for="email">Adresse e-mail</label><div class="input-icon">${ic('mail')}<input class="input" id="email" name="email" type="email" autocomplete="email" inputmode="email" required></div></div>
      ${pwField('password', 'Mot de passe (8 caractères minimum)', 'new-password')}
      <div class="field"><span class="label">Vous êtes</span>
        <div class="grid c2" role="radiogroup">${roles.map(([v, l, i], k) => html`<label class="option" style="cursor:pointer;min-height:3rem"><input type="radio" name="role" value="${v}" ${k === 0 ? raw('checked') : ''} style="accent-color:var(--accent)">${ic(i)}<span>${l}</span></label>`)}</div></div>
      <div class="field" id="schoolbox"><label for="ecole">Votre établissement</label><div class="input-icon">${ic('school')}<select class="input" id="ecole" name="ecole"><option value="">Chargement…</option></select></div>
        <span class="hint" id="schoolhint">Vous entrez tout de suite dans l’établissement.</span></div>
      <div id="newbox" hidden><div class="field"><label for="sname">Nom de votre établissement</label><div class="input-icon">${ic('landmark')}<input class="input" id="sname" name="sname" maxlength="120" placeholder="Ex. Institut Lumumba"></div></div>
        <div class="field"><label for="scity">Ville</label><div class="input-icon">${ic('map-pin')}<input class="input" id="scity" name="scity" maxlength="80" placeholder="Ex. Kinshasa"></div></div></div>
      <button class="btn primary block" type="submit">Créer mon compte</button>
    </form>
    <p class="center muted">Déjà un compte ? <a href="#/connexion"><b>Se connecter</b></a></p>`));
  const f = ctx.el.querySelector('#f'); bindEye(f);
  const sel = f.elements.ecole;
  fillSchools(sel, store.get('ei.ecole'), 'Choisir votre établissement');
  sel.addEventListener('schools', () => { if (sel.dataset.count === '0') f.querySelector('#schoolhint').textContent = 'Aucun établissement n’est ouvert pour l’instant. Si vous le dirigez, choisissez « Direction » pour l’inscrire.'; });
  const toggle = () => { const r = f.elements.role.value; f.querySelector('#schoolbox').hidden = r === 'school_admin'; f.querySelector('#newbox').hidden = r !== 'school_admin'; f.querySelector('#schoolhint').textContent = r === 'teacher' ? 'La direction de l’établissement valide votre accès d’un simple clic.' : 'Vous entrez tout de suite dans l’établissement.'; };
  f.querySelectorAll('[name=role]').forEach((r) => r.addEventListener('change', toggle));
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f);
    const d = formData(f); let bad = false;
    if (d.nom.length < 3) { setFieldError(f, 'nom', 'Saisissez votre nom complet.'); bad = true; }
    if (!email_ok(d.email)) { setFieldError(f, 'email', 'Saisissez une adresse e-mail valide.'); bad = true; }
    if ((d.password || '').length < 8) { setFieldError(f, 'password', 'Au moins 8 caractères.'); bad = true; }
    if (d.role !== 'school_admin' && !d.ecole) { setFieldError(f, 'ecole', 'Choisissez votre établissement.'); bad = true; }
    if (d.role === 'school_admin' && (d.sname || '').length < 2) { setFieldError(f, 'sname', 'Saisissez le nom de l’établissement.'); bad = true; }
    if (bad) return;
    await busy(f.querySelector('[type=submit]'), async () => {
      try {
        store.set('ei.intent', JSON.stringify(d.role === 'school_admin' ? { newSchool: { name: d.sname, city: d.scity } } : { school: d.ecole, role: d.role }));
        if (d.ecole) store.set('ei.ecole', d.ecole);
        const { needsConfirmation } = await A.signUp({ email: d.email, password: d.password, full_name: d.nom });
        if (needsConfirmation) go(`/verifier-email?e=${encodeURIComponent(d.email)}`);
      } catch (err) {
        store.set('ei.intent', null);
        toast(friendly(err), 'bad');
      }
    });
  });
}

export function verifyEmail(ctx) {
  const mail = query().get('e') || '';
  mount(ctx.el, wrap(html`${brand('Vérifiez votre messagerie')}
    <div class="card col center"><span class="icobox c-tq" style="margin:0 auto;width:3.75rem;height:3.75rem">${ic('mail')}</span>
      <h2>Un e-mail vous a été envoyé</h2>
      <p class="muted">Ouvrez le message reçu${mail ? html` sur <b>${mail}</b>` : ''} et appuyez sur le lien de confirmation. Pensez à regarder dans les courriers indésirables. Revenez ensuite vous connecter.</p>
      <a class="btn primary block" href="#/connexion">J’ai confirmé : me connecter</a>
      ${mail ? html`<button class="btn block" id="again">Renvoyer l’e-mail</button>` : ''}</div>`));
  ctx.el.querySelector('#again')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    try { await A.resendConfirmation(mail); toast('E-mail renvoyé. Patientez quelques instants.', 'ok'); } catch (err) { toast(friendly(err), 'bad'); }
  }));
}

// ---------- Mot de passe ----------
export function forgot(ctx) {
  mount(ctx.el, wrap(html`${brand('Mot de passe oublié')}
    <form class="form card" id="f" novalidate>
      <p class="muted">Saisissez votre adresse e-mail : nous vous enverrons un lien pour choisir un nouveau mot de passe.</p>
      <div class="field"><label for="email">Adresse e-mail</label><div class="input-icon">${ic('mail')}<input class="input" id="email" name="email" type="email" autocomplete="email" required></div></div>
      <button class="btn primary block" type="submit">Envoyer le lien</button>
    </form><p class="center"><a href="#/connexion">Retour à la connexion</a></p>`));
  const f = ctx.el.querySelector('#f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (!email_ok(d.email)) return setFieldError(f, 'email', 'Saisissez une adresse e-mail valide.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try { await A.sendReset(d.email); toast('Si un compte existe avec cette adresse, un e-mail vient de partir.', 'ok'); go('/connexion'); } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}
export function newPassword(ctx) {
  mount(ctx.el, wrap(html`${brand('Nouveau mot de passe')}
    <form class="form card" id="f" novalidate>${pwField('password', 'Nouveau mot de passe (8 caractères minimum)', 'new-password')}
      <button class="btn primary block" type="submit">Enregistrer</button></form>`));
  const f = ctx.el.querySelector('#f'); bindEye(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if ((d.password || '').length < 8) return setFieldError(f, 'password', 'Au moins 8 caractères.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try { await A.setPassword(d.password); toast('Mot de passe modifié.', 'ok'); go('/accueil'); } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}

// ---------- Rejoindre un établissement ----------
export async function join(ctx) {
  const roles = [['student', 'Élève', 'graduation-cap'], ['teacher', 'Professeur', 'pen-line'], ['parent', 'Parent', 'users']];
  const mine = A.waiting();
  mount(ctx.el, wrap(html`
    ${brand('Rejoindre un établissement')}
    ${mine.length ? html`<div class="card"><h3>Vos demandes en cours</h3><div class="list">${mine.map((m) => html`<div class="item"><span class="icobox s">${ic('clock')}</span><span class="grow"><strong>${m.schools?.name}</strong><span>${roleLabel(m.role)} · en attente de validation</span></span><button class="btn small" data-cancel="${m.id}">Annuler</button></div>`)}</div></div>` : ''}
    <form class="form card" id="f" novalidate>
      <div class="field"><label for="ecole">Établissement</label><div class="input-icon">${ic('school')}<select class="input" id="ecole" name="ecole"><option value="">Chargement…</option></select></div></div>
      <div class="field"><span class="label">Vous êtes</span><div class="grid c2">${roles.map(([v, l, i], k) => html`<label class="option" style="cursor:pointer;min-height:3rem"><input type="radio" name="role" value="${v}" ${k === 0 ? raw('checked') : ''} style="accent-color:var(--accent)">${ic(i)}<span>${l}</span></label>`)}</div></div>
      <button class="btn primary block" type="submit">Continuer</button>
    </form>
    <a class="btn block" href="#/nouvelle-ecole">${ic('landmark')}Je dirige un établissement : l’inscrire</a>
    <button class="btn ghost block" id="out">Se déconnecter</button>`));
  const f = ctx.el.querySelector('#f');
  fillSchools(f.elements.ecole, store.get('ei.ecole'), 'Choisir votre établissement');
  ctx.el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => busy(b, async () => { try { await A.cancelJoin(b.dataset.cancel); go('/rejoindre'); } catch (e) { toast(friendly(e), 'bad'); } })));
  ctx.el.querySelector('#out').addEventListener('click', () => A.signOut());
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (!d.ecole) return setFieldError(f, 'ecole', 'Choisissez votre établissement.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try { await A.requestJoin(d.ecole, d.role); toast(d.role === 'teacher' ? 'Demande envoyée à la direction.' : 'Bienvenue !', 'ok'); go(d.role === 'teacher' ? '/attente' : '/accueil'); } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}

export function newSchool(ctx) {
  mount(ctx.el, wrap(html`${brand('Inscrire mon établissement')}
    <form class="form card" id="f" novalidate>
      <p class="muted">Votre établissement est créé tout de suite. Vous pourrez ensuite ajouter vos classes et vos matières, et valider vos professeurs.</p>
      <div class="field"><label for="name">Nom de l’établissement</label><div class="input-icon">${ic('school')}<input class="input" id="name" name="name" required maxlength="120" placeholder="Ex. Institut Lumumba"></div></div>
      <div class="field"><label for="city">Ville</label><div class="input-icon">${ic('map-pin')}<input class="input" id="city" name="city" maxlength="80" placeholder="Ex. Kinshasa"></div></div>
      <button class="btn primary block" type="submit">Créer mon établissement</button>
    </form><a class="btn ghost block" href="#/rejoindre">Retour</a>`));
  const f = ctx.el.querySelector('#f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (d.name.length < 2) return setFieldError(f, 'name', 'Saisissez le nom de l’établissement.');
    await busy(f.querySelector('[type=submit]'), async () => {
      try { await A.requestSchool(d.name, d.city); store.set('ei.intent', null); await A.refreshMembers(); await A.loadContext(); toast('Établissement créé.', 'ok'); go('/accueil'); } catch (err) { toast(friendly(err), 'bad'); }
    });
  });
}

// ---------- Attente ----------
export async function waiting(ctx) {
  const draw = () => {
    const mine = A.waiting();
    mount(ctx.el, wrap(html`${brand('Demande en attente')}
      <div class="card col">
        <span class="icobox c-or" style="width:3.75rem;height:3.75rem;margin:0 auto">${ic('clock')}</span>
        <h2 class="center">En attente de validation</h2>
        <p class="muted center">La direction de l’établissement doit valider votre accès (un clic). Vous serez prévenu(e) dès que c’est fait ; cette page se met à jour toute seule.</p>
        <div class="list">${mine.map((m) => html`<div class="item"><span class="icobox s">${ic('school')}</span><span class="grow"><strong>${m.schools?.name}</strong><span>${roleLabel(m.role)} · demandé ${dRel(m.created_at)}</span></span><button class="btn small" data-cancel="${m.id}">Annuler</button></div>`)}</div>
      </div>
      <button class="btn block" id="refresh">${ic('refresh-cw')}Actualiser</button>
      <a class="btn block" href="#/rejoindre">Faire une autre demande</a>
      <button class="btn ghost block" id="out">Se déconnecter</button>`));
    ctx.el.querySelector('#refresh').addEventListener('click', (e) => busy(e.currentTarget, check));
    ctx.el.querySelector('#out').addEventListener('click', () => A.signOut());
    ctx.el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => busy(b, async () => { try { await A.cancelJoin(b.dataset.cancel); if (!A.waiting().length) go('/rejoindre'); else draw(); } catch (e) { toast(friendly(e), 'bad'); } })));
  };
  const check = async () => {
    try { await A.loadContext(); } catch { /* hors connexion */ }
    if (!ctx.alive()) return;
    if (A.active().length) { toast('Votre inscription est acceptée.', 'ok'); go('/accueil'); } else draw();
  };
  draw();
  const timer = setInterval(check, 6000);
  const off = live('school_members', `user_id=eq.${S.user.id}`, check, { poll: 6000 });
  ctx.onLeave(() => { clearInterval(timer); off(); });
}

export function schoolWaiting(ctx) {
  const sc = S.current?.schools; const sus = sc?.status === 'suspended';
  mount(ctx.el, wrap(html`${brand(sc?.name || '')}
    <div class="card col center"><span class="icobox ${sus ? 'c-ro' : 'c-or'}" style="width:3.75rem;height:3.75rem;margin:0 auto">${ic(sus ? 'ban' : 'clock')}</span>
      <h2>${sus ? 'Établissement suspendu' : 'Établissement en cours de validation'}</h2>
      <p class="muted">${sus ? 'L’accès à cet établissement est suspendu pour le moment. Contactez la plateforme pour en savoir plus.' : 'L’équipe de la plateforme examine votre demande. Vous pourrez commencer à configurer l’établissement dès sa validation.'}</p>
      <button class="btn primary block" id="refresh">${ic('refresh-cw')}Actualiser</button>
      <a class="btn block" href="#/rejoindre">Rejoindre un autre établissement</a>
      <button class="btn ghost block" id="out">Se déconnecter</button></div>`));
  ctx.el.querySelector('#refresh').addEventListener('click', (e) => busy(e.currentTarget, async () => { await A.loadContext().catch(() => {}); if (S.current?.schools?.status === 'active') go('/accueil'); else toast('Pas de changement pour le moment.'); }));
  ctx.el.querySelector('#out').addEventListener('click', () => A.signOut());
}
export { confirmBox, empty, badge };
