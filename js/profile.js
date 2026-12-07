// Profil et paramètres.
import { db } from './supabase.js';
import * as A from './auth.js';
import { S, role, school, schoolId, active } from './auth.js';
import { html, ic, mount, busy, formData, toast, avatar, badge, size, confirmBox, setFieldError, clearErrors, applyTheme, raw, dDate } from './ui.js';
import { friendly } from './errors.js';
import { roleLabel } from './permissions.js';
import * as F from './files.js';
import { go } from './router.js';
import { saverMode, setSaver } from './display.js';
import { chooseSpace, top } from './layout.js';

export async function profile(ctx) {
  top({ title: 'Profil et paramètres' });
  const r = role(); const sc = school();
  const draw = async () => {
    let code = null;
    if (r === 'student') { const { data } = await db.from('student_codes').select('code').eq('student_id', S.user.id).eq('school_id', schoolId()).maybeSingle(); code = data?.code; }
    const saved = await F.listSaved();
    const theme = document.documentElement.getAttribute('data-theme') || 'sombre';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;
    const canInstall = !!window.__installPrompt;
    mount(ctx.el, html`
    <div class="page narrow">
      <section class="card col center" style="align-items:center">
        <div style="position:relative">${avatar(S.profile, 'l', S.avatar)}</div>
        <div><h1>${S.profile?.full_name || 'Mon profil'}</h1><p class="muted">${S.user.email}</p></div>
        <div class="row wrap" style="justify-content:center">${badge(roleLabel(r), 'gold')}${sc && r !== 'super' ? badge(sc.name) : ''}</div>
        ${schoolId() ? html`<label class="btn small" style="cursor:pointer">${ic('camera')}Changer ma photo<input id="photo" type="file" accept="image/jpeg,image/png,image/webp" hidden></label>` : ''}
      </section>

      ${code ? html`<section class="card accent col"><h3>Mon code élève</h3><p class="muted">Donnez ce code à votre parent : il lui permet de demander le suivi de vos résultats. L’administration doit ensuite valider le lien.</p><div class="row between"><span class="code">${code}</span><button class="btn small" id="copy">${ic('copy')}Copier</button></div></section>` : ''}

      <form class="card form" id="f" novalidate>
        <h3>Mes informations</h3>
        <div class="field"><label for="n">Nom complet</label><input class="input" id="n" name="full_name" value="${S.profile?.full_name || ''}" maxlength="80" required autocomplete="name"></div>
        <div class="field"><label for="p">Téléphone (facultatif)</label><input class="input" id="p" name="phone" value="${S.profile?.phone || ''}" maxlength="30" inputmode="tel" autocomplete="tel"></div>
        <button class="btn primary" type="submit">Enregistrer</button>
      </form>

      <section class="card col">
        <h3>Mes établissements</h3>
        <div class="list">${S.members.map((m) => html`<div class="item"><span class="icobox s">${ic('school')}</span><span class="grow"><strong>${m.schools?.name}</strong><span>${roleLabel(m.role)}</span></span>${m.status === 'pending' ? badge('En attente', 'warn') : m.schools?.status !== 'active' ? badge(m.schools?.status === 'suspended' ? 'Suspendu' : 'À valider', 'warn') : S.current?.id === m.id && S.mode !== 'super' ? badge('Actuel', 'ok') : ''}</div>`)}</div>
        <div class="row wrap">${active().length + (S.isSuper ? 1 : 0) > 1 ? html`<button class="btn small" id="space">${ic('refresh-cw')}Changer d’espace</button>` : ''}<a class="btn small" href="#/rejoindre">${ic('plus')}Rejoindre un autre établissement</a></div>
      </section>

      <section class="card col">
        <h3>Apparence</h3>
        <div class="tabs" role="radiogroup" aria-label="Thème">
          <button class="tab" role="radio" aria-selected="${theme !== 'clair'}" data-theme="sombre">${ic('moon')}Sombre</button>
          <button class="tab" role="radio" aria-selected="${theme === 'clair'}" data-theme="clair">${ic('sun')}Clair</button>
        </div>
      </section>

      <section class="card col">
        <h3>Économie de données</h3><p class="muted small">Les photos sont affichées par défaut. Choisissez « Sans photos » si votre forfait de données est limité.</p>
        <div class="tabs" role="radiogroup" aria-label="Économie de données">${[['0', 'Avec photos'], ['1', 'Sans photos']].map(([k, l]) => html`<button class="tab" role="radio" aria-selected="${saverMode() === k}" data-sv="${k}">${l}</button>`)}</div>
      </section>

      <section class="card col">
        <h3>Documents sur cet appareil</h3>
        ${saved.length ? html`<p class="muted">${saved.length} document${saved.length > 1 ? 's' : ''} lisible${saved.length > 1 ? 's' : ''} sans connexion, soit ${size(saved.reduce((s, x) => s + (x.size || 0), 0))}.</p>
          <div class="list">${saved.map((d) => html`<div class="item"><span class="icobox s c-bl">${ic('file-text')}</span><span class="grow"><strong class="ellipsis">${d.meta?.title || 'Document'}</strong><span>${size(d.size)}</span></span><button class="btn small icon" data-unsave="${d.path}" aria-label="Retirer de l’appareil">${ic('trash-2')}</button></div>`)}</div>` : html`<p class="muted">Aucun document téléchargé. Dans la bibliothèque, appuyez sur « Hors ligne » pour lire un document sans connexion.</p>`}
      </section>

      ${canInstall || ios ? html`<section class="card col"><h3>Installer l’application</h3>${canInstall ? html`<p class="muted">Ajoutez École Intelligente à votre écran d’accueil pour l’ouvrir comme une application.</p><button class="btn primary" id="install">${ic('smartphone')}Installer</button>` : html`<p class="muted">Sur iPhone : appuyez sur le bouton Partager de Safari, puis « Sur l’écran d’accueil ».</p>`}</section>` : ''}

      <form class="card form" id="pw" novalidate>
        <h3>Sécurité</h3>
        <div class="field"><label for="np">Nouveau mot de passe</label><input class="input" id="np" name="password" type="password" minlength="8" autocomplete="new-password" placeholder="8 caractères minimum"></div>
        <button class="btn" type="submit">Changer le mot de passe</button>
      </form>

      <button class="btn outline-danger block" id="out">${ic('log-out')}Se déconnecter</button>
      <p class="small muted center">École Intelligente · version 1.0.0<br>Une école plus proche de vous, partout en RDC.</p>
    </div>`);
    bind();
  };
  const bind = () => {
    const el = ctx.el;
    el.querySelector('#copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(el.querySelector('.code').textContent); toast('Code copié.', 'ok'); } catch { toast('Copie impossible : recopiez le code à la main.'); } });
    el.querySelector('#space')?.addEventListener('click', chooseSpace);
    el.querySelector('#install')?.addEventListener('click', async () => { const p = window.__installPrompt; if (!p) return; p.prompt(); await p.userChoice.catch(() => {}); window.__installPrompt = null; draw(); });
    el.querySelectorAll('[data-sv]').forEach((b) => b.addEventListener('click', () => { setSaver(b.dataset.sv); toast('Appliqué aux prochaines pages.', 'ok'); draw(); }));
    el.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', () => { applyTheme(b.dataset.theme === 'clair' ? 'clair' : null); draw(); }));
    el.querySelectorAll('[data-unsave]').forEach((b) => b.addEventListener('click', async () => { await F.unsave(b.dataset.unsave); toast('Document retiré de l’appareil.', 'ok'); draw(); }));
    el.querySelector('#out').addEventListener('click', async () => { if (await confirmBox({ title: 'Se déconnecter ?', text: 'Les documents et brouillons enregistrés sur cet appareil seront effacés.', ok: 'Se déconnecter' })) A.signOut(); });
    const f = el.querySelector('#f');
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(f); const d = formData(f);
      if (d.full_name.length < 3) return setFieldError(f, 'full_name', 'Saisissez votre nom complet.');
      await busy(f.querySelector('[type=submit]'), async () => {
        try { const { error } = await db.from('profiles').update({ full_name: d.full_name, phone: d.phone }).eq('id', S.user.id); if (error) throw error; await A.refreshProfile(); toast('Profil enregistré.', 'ok'); draw(); } catch (err) { toast(friendly(err), 'bad'); }
      });
    });
    const pw = el.querySelector('#pw');
    pw.addEventListener('submit', async (e) => {
      e.preventDefault(); clearErrors(pw); const d = formData(pw);
      if ((d.password || '').length < 8) return setFieldError(pw, 'password', 'Au moins 8 caractères.');
      await busy(pw.querySelector('[type=submit]'), async () => { try { await A.setPassword(d.password); pw.reset(); toast('Mot de passe modifié.', 'ok'); } catch (err) { toast(friendly(err), 'bad'); } });
    });
    el.querySelector('#photo')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Choisissez une photo JPG, PNG ou WebP.', 'bad');
      try {
        const small = await F.prepare(file, { maxSide: 480, quality: 0.8 });
        const path = F.pathFor(schoolId(), 'avatars', 'me', S.user.id, small.name || 'photo.jpg');
        await F.upload(path, small);
        const old = S.profile?.avatar_path;
        const { error } = await db.from('profiles').update({ avatar_path: path }).eq('id', S.user.id); if (error) throw error;
        if (old && old !== path) F.remove(old);
        await A.refreshProfile(); toast('Photo mise à jour.', 'ok'); draw();
      } catch (err) { toast(friendly(err), 'bad'); }
    });
  };
  await draw();
}
export { go, dDate, raw };
