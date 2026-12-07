// Bibliothèque numérique : recherche, filtres, favoris, historique, lecture et téléchargement hors connexion.
import { db } from '../supabase.js';
import { S, role, schoolId } from '../auth.js';
import * as D from '../data.js';
import { banner } from '../images.js';
import { html, ic, mount, busy, formData, toast, empty, skeleton, badge, size, debounce, setFieldError, clearErrors, sheet, confirmBox, raw, dDate } from '../ui.js';
import { friendly, isNetworkError } from '../errors.js';
import { top } from '../layout.js';
import { go } from '../router.js';
import * as F from '../files.js';
import * as local from '../offline.js';

export const CATS = [['manuel', 'Manuels', 'book'], ['livre', 'Livres', 'book-marked'], ['pdf', 'PDF', 'file-text'], ['examen', 'Anciens examens', 'clipboard-list'], ['annale', 'Annales', 'history'], ['exercice_corrige', 'Exercices corrigés', 'list-checks'], ['fiche', 'Fiches de révision', 'bookmark'], ['pedagogique', 'Documents pédagogiques', 'presentation']];
const catName = (k) => CATS.find((c) => c[0] === k)?.[1] || 'Document';
const catIcon = (k) => CATS.find((c) => c[0] === k)?.[2] || 'file-text';

export async function list(ctx) {
  top({ title: 'Bibliothèque' });
  const staff = role() === 'teacher' || role() === 'school_admin';
  mount(ctx.el, html`<div class="page">${skeleton(5)}</div>`);
  const load = async () => {
    const [rows, favs, hist, subs, cls] = await Promise.all([
      D.q('library', () => db.from('resources').select('*, subjects(name), classes(name)').eq('school_id', schoolId()).order('created_at', { ascending: false }).limit(400)),
      D.q('favs', () => db.from('favorites').select('resource_id').eq('user_id', S.user.id)),
      D.q('hist', () => db.from('reading_history').select('resource_id,last_page,last_read_at').eq('user_id', S.user.id).order('last_read_at', { ascending: false }).limit(50)),
      D.subjects(), D.myClasses(),
    ]);
    return { rows, favs: new Set(favs.map((f) => f.resource_id)), hist, subs, cls };
  };
  let st; try { st = await load(); } catch (e) { return mount(ctx.el, html`<div class="page">${empty('library', 'Bibliothèque indisponible', friendly(e), html`<button class="btn primary" onclick="location.reload()">Réessayer</button>`)}</div>`); }
  if (!ctx.alive()) return;
  let saved = new Set((await F.listSaved()).map((s) => s.path));
  const f = { tab: 'tout', cat: '', term: '', subject: '', cls: '' };
  const draw = () => {
    let rows = st.rows;
    if (f.tab === 'favoris') rows = rows.filter((r) => st.favs.has(r.id));
    if (f.tab === 'recents') { const order = new Map(st.hist.map((h, i) => [h.resource_id, i])); rows = rows.filter((r) => order.has(r.id)).sort((a, b) => order.get(a.id) - order.get(b.id)); }
    if (f.tab === 'hors') rows = rows.filter((r) => r.file_path && saved.has(r.file_path));
    if (f.cat) rows = rows.filter((r) => r.category === f.cat);
    if (f.subject) rows = rows.filter((r) => r.subject_id === f.subject);
    if (f.cls) rows = rows.filter((r) => r.class_id === f.cls);
    if (f.term) rows = rows.filter((r) => `${r.title} ${r.author || ''} ${r.subjects?.name || ''}`.toLowerCase().includes(f.term));
    const box = ctx.el.querySelector('#rows');
    mount(box, rows.length ? html`<div class="grid auto">${rows.map((r) => {
      const isSaved = r.file_path && saved.has(r.file_path);
      return html`<article class="card row" style="gap:0.75rem">
        <span class="icobox c-or">${ic(catIcon(r.category))}</span>
        <a class="grow" href="#/lire/${r.id}" style="color:inherit;text-decoration:none"><strong class="clamp2" style="display:block">${r.title}</strong>
          <span class="muted small">${catName(r.category)}${r.size ? ` · ${size(r.size)}` : ''}${r.subjects?.name ? ` · ${r.subjects.name}` : ''}${r.classes?.name ? ` · ${r.classes.name}` : ''}</span>
          ${r.visibility !== 'school' && staff ? html`<span style="display:block">${badge(r.visibility === 'class' ? 'Classe' : 'Personnel', 'info')}</span>` : ''}</a>
        <div class="col" style="gap:0.375rem">
          <button class="btn small icon" data-fav="${r.id}" aria-pressed="${st.favs.has(r.id)}" aria-label="${st.favs.has(r.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}" style="${st.favs.has(r.id) ? 'color:var(--gold)' : ''}">${ic('star')}</button>
          ${r.file_path ? html`<button class="btn small icon" data-off="${r.id}" aria-label="${isSaved ? 'Retirer de l’appareil' : 'Télécharger pour lire hors connexion'}" style="${isSaved ? 'color:var(--accent)' : ''}">${ic(isSaved ? 'check-check' : 'cloud-download')}</button>` : ''}
        </div></article>`;
    })}</div>` : empty('library', f.tab === 'hors' ? 'Rien sur cet appareil' : f.tab === 'favoris' ? 'Aucun favori' : 'Aucun document trouvé', f.tab === 'hors' ? 'Appuyez sur l’icône de téléchargement d’un document pour le lire sans connexion.' : f.tab === 'tout' && !st.rows.length ? (staff ? 'Ajoutez les livres et documents de votre école.' : 'La bibliothèque de votre école est encore vide.') : 'Essayez d’autres mots ou retirez un filtre.'));
  };
  mount(ctx.el, html`<div class="page">
    ${banner('bibliotheque')}
    <div class="section-title"><h1>Bibliothèque</h1>${staff ? html`<button class="btn primary small" id="add">${ic('plus')}Ajouter</button>` : ''}</div>
    <div class="input-icon">${ic('search')}<input class="input" id="s" type="search" placeholder="Rechercher par titre, auteur ou matière…" aria-label="Rechercher dans la bibliothèque"></div>
    <div class="tabs" role="tablist">${[['tout', 'Tout'], ['favoris', 'Favoris'], ['recents', 'Lus récemment'], ['hors', 'Hors ligne']].map(([k, l]) => html`<button class="tab" role="tab" data-tab="${k}" aria-selected="${k === 'tout'}">${l}</button>`)}</div>
    <div class="chips" id="cats"><button class="chip" aria-pressed="true" data-cat="">Toutes catégories</button>${CATS.map(([k, l]) => html`<button class="chip" aria-pressed="false" data-cat="${k}">${l}</button>`)}</div>
    <div class="grid c2"><select class="input" id="fs" aria-label="Filtrer par matière"><option value="">Toutes les matières</option>${st.subs.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</select>
      <select class="input" id="fc" aria-label="Filtrer par classe"><option value="">Toutes les classes</option>${st.cls.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select></div>
    <div class="card gold row" style="gap:0.75rem"><span class="icobox c-or">${ic('cloud-download')}</span><div class="grow"><strong>Mode hors connexion</strong><p class="small muted">Téléchargez vos documents pour les consulter sans Internet.</p></div></div>
    <div id="rows"></div></div>`);
  draw();
  const el = ctx.el;
  el.querySelector('#s').addEventListener('input', debounce((e) => { f.term = e.target.value.trim().toLowerCase(); draw(); }, 150));
  el.querySelector('#fs').addEventListener('change', (e) => { f.subject = e.target.value; draw(); });
  el.querySelector('#fc').addEventListener('change', (e) => { f.cls = e.target.value; draw(); });
  el.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; f.tab = b.dataset.tab; el.querySelectorAll('.tabs .tab').forEach((x) => x.setAttribute('aria-selected', String(x === b))); draw(); });
  el.querySelector('#cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; f.cat = b.dataset.cat; el.querySelectorAll('#cats .chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); });
  el.querySelector('#rows').addEventListener('click', async (e) => {
    const fav = e.target.closest('[data-fav]'); const off = e.target.closest('[data-off]');
    if (fav) {
      const id = fav.dataset.fav; const on = st.favs.has(id);
      try {
        if (on) { const { error } = await db.from('favorites').delete().eq('user_id', S.user.id).eq('resource_id', id); if (error) throw error; st.favs.delete(id); }
        else { const { error } = await db.from('favorites').insert({ user_id: S.user.id, resource_id: id, school_id: schoolId() }); if (error) throw error; st.favs.add(id); }
        draw();
      } catch (err) { toast(friendly(err), 'bad'); }
    }
    if (off) {
      const r = st.rows.find((x) => x.id === off.dataset.off);
      await busy(off, async () => {
        try {
          if (saved.has(r.file_path)) { await F.unsave(r.file_path); saved.delete(r.file_path); toast('Retiré de l’appareil.', 'ok'); }
          else { await F.saveOffline(r.file_path, { title: r.title, name: r.file_name, mime: r.mime }); saved.add(r.file_path); toast('Document disponible hors connexion.', 'ok'); }
          draw();
        } catch (err) { toast(isNetworkError(err) ? 'Téléchargement impossible sans connexion.' : friendly(err), 'bad'); }
      });
    }
  });
  el.querySelector('#add')?.addEventListener('click', () => addDialog(st, async () => { await local.forget(`${schoolId()}:${S.user.id}:library`); list(ctx); }));
}

function addDialog(st, done) {
  const mine = st.cls;
  const s = sheet(html`<h2>Ajouter un document</h2>
    <form class="form" id="f" novalidate>
      <div class="field"><label for="t">Titre</label><input class="input" id="t" name="title" maxlength="160" required></div>
      <div class="field"><label for="a">Auteur (facultatif)</label><input class="input" id="a" name="author" maxlength="120"></div>
      <div class="field"><label for="c">Catégorie</label><select class="input" id="c" name="category">${CATS.map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></div>
      <div class="grid c2"><div class="field"><label for="s">Matière</label><select class="input" id="s" name="subject"><option value="">Aucune</option>${st.subs.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></div>
        <div class="field"><label for="k">Classe</label><select class="input" id="k" name="cls"><option value="">Toute l’école</option>${mine.map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select></div></div>
      <div class="field"><label for="v">Qui peut le voir ?</label><select class="input" id="v" name="visibility"><option value="school">Toute l’école</option><option value="class">Seulement la classe choisie</option><option value="staff">Seulement les professeurs</option></select></div>
      <div class="field"><span class="label">Fichier (25 Mo maximum)</span><label class="filebox">${ic('upload')}<span id="fn">Choisir un fichier PDF, image ou document</span><input id="file" name="file" type="file" accept=".pdf,.epub,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,image/*"></label></div>
      <div class="field"><label for="u">…ou une adresse web (https)</label><input class="input" id="u" name="url" type="url" inputmode="url" placeholder="https://"></div>
      <div class="row wrap" style="justify-content:flex-end"><button type="button" class="btn" data-close>Annuler</button><button class="btn primary" type="submit">Publier</button></div>
    </form>`);
  const f = s.el.querySelector('#f');
  f.elements.file.addEventListener('change', () => { s.el.querySelector('#fn').textContent = f.elements.file.files[0]?.name || 'Choisir un fichier'; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrors(f); const d = formData(f);
    if (!d.title) return setFieldError(f, 'title', 'Donnez un titre.');
    if (!d.file && !d.url) return setFieldError(f, 'url', 'Choisissez un fichier ou indiquez une adresse web.');
    if (d.url && !/^https:\/\//i.test(d.url)) return setFieldError(f, 'url', 'L’adresse doit commencer par https://');
    if (d.visibility === 'class' && !d.cls) return setFieldError(f, 'cls', 'Choisissez la classe concernée.');
    await busy(f.querySelector('[type=submit]'), async () => {
      let path = null;
      try {
        let file = null; if (d.file) file = await F.prepare(d.file);
        if (file) { path = F.pathFor(schoolId(), 'resources', 'lib', S.user.id, file.name); await F.upload(path, file); }
        const { error } = await db.from('resources').insert({ school_id: schoolId(), owner_id: S.user.id, title: d.title, author: d.author, category: d.category, subject_id: d.subject || null, class_id: d.cls || null, visibility: d.visibility, file_path: path, file_name: file?.name || null, mime: file?.type || null, size: file?.size || 0, external_url: d.url || null });
        if (error) throw error;
        toast('Document publié.', 'ok'); s.close(); done();
      } catch (err) { if (path) F.remove(path); toast(friendly(err), 'bad'); }
    });
  });
}

// ---------- Lecteur ----------
let pdfjs = null;
async function loadPdf() {
  if (pdfjs) return pdfjs;
  pdfjs = await import(new URL('../../vendor/pdf.min.mjs', import.meta.url).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdf.worker.min.mjs', import.meta.url).href;
  return pdfjs;
}

export async function reader(ctx) {
  top({ title: 'Lecture', back: '/bibliotheque' });
  mount(ctx.el, html`<div class="page narrow">${skeleton(3)}</div>`);
  const id = ctx.params.id;
  const r = await D.q(`res:${id}`, () => db.from('resources').select('*, subjects(name), classes(name)').eq('id', id).maybeSingle());
  if (!ctx.alive()) return;
  if (!r) return mount(ctx.el, html`<div class="page narrow">${empty('library', 'Document introuvable', 'Ce document n’existe plus ou ne vous est pas accessible.', html`<a class="btn primary" href="#/bibliotheque">Retour</a>`)}</div>`);
  top({ title: r.title, back: '/bibliotheque' });
  const owner = r.owner_id === S.user.id || role() === 'school_admin';
  const isSaved = r.file_path ? await F.isSaved(r.file_path) : false;
  mount(ctx.el, html`<div class="page narrow">
    <section class="card col"><div class="row"><span class="icobox c-or">${ic(catIcon(r.category))}</span><div class="grow"><h1 style="font-size:1.25rem">${r.title}</h1><p class="muted small">${catName(r.category)}${r.author ? ` · ${r.author}` : ''}${r.subjects?.name ? ` · ${r.subjects.name}` : ''} · ajouté le ${dDate(r.created_at)}</p></div></div>
      <div class="row wrap">${r.file_path ? html`<button class="btn small" id="dl">${ic('download')}Télécharger</button><button class="btn small" id="off">${ic(isSaved ? 'check-check' : 'cloud-download')}${isSaved ? 'Disponible hors ligne' : 'Lire hors ligne'}</button>` : ''}${r.external_url ? html`<a class="btn small" href="${r.external_url}" target="_blank" rel="noopener noreferrer">${ic('external-link')}Ouvrir le lien</a>` : ''}${owner ? html`<button class="btn small outline-danger" id="del">${ic('trash-2')}Supprimer</button>` : ''}</div></section>
    <section class="card pdfbox" id="view" aria-live="polite">${r.file_path ? skeleton(2) : html`<p class="muted">Ce document est un lien externe. Utilisez le bouton « Ouvrir le lien ».</p>`}</section></div>`);
  const view = ctx.el.querySelector('#view');
  ctx.el.querySelector('#dl')?.addEventListener('click', (e) => busy(e.currentTarget, async () => { try { await F.openFile(r.file_path, r.file_name || r.title); } catch (err) { toast(isNetworkError(err) ? 'Téléchargement impossible sans connexion.' : friendly(err), 'bad'); } }));
  ctx.el.querySelector('#off')?.addEventListener('click', (e) => busy(e.currentTarget, async () => {
    try { if (await F.isSaved(r.file_path)) { await F.unsave(r.file_path); toast('Retiré de l’appareil.', 'ok'); } else { await F.saveOffline(r.file_path, { title: r.title, name: r.file_name, mime: r.mime }); toast('Document disponible hors connexion.', 'ok'); } reader(ctx); } catch (err) { toast(isNetworkError(err) ? 'Téléchargement impossible sans connexion.' : friendly(err), 'bad'); }
  }));
  ctx.el.querySelector('#del')?.addEventListener('click', async () => {
    if (!(await confirmBox({ title: 'Supprimer ce document ?', text: 'Il disparaîtra de la bibliothèque.', ok: 'Supprimer', danger: true }))) return;
    const { error } = await db.from('resources').delete().eq('id', id); if (error) return toast(friendly(error), 'bad');
    F.remove(r.file_path); await F.unsave(r.file_path).catch(() => {}); toast('Document supprimé.', 'ok'); go('/bibliotheque');
  });
  if (!r.file_path) return;
  try {
    const blob = await F.blobOf(r.file_path);
    if (!ctx.alive()) return;
    if (F.isImage(r.mime, r.file_name)) {
      const u = URL.createObjectURL(blob); ctx.onLeave(() => URL.revokeObjectURL(u));
      mount(view, html`<img src="${u}" alt="${r.title}" style="border-radius:0.625rem;max-width:100%">`);
    } else if (F.isPdf(r.mime, r.file_name)) await renderPdf(ctx, view, blob, id);
    else mount(view, html`<div class="empty"><span class="icobox c-bl">${ic('file-text')}</span><h3>Aperçu indisponible</h3><p>Ce type de fichier s’ouvre dans une autre application : utilisez « Télécharger ».</p></div>`);
  } catch (err) {
    mount(view, html`<div class="empty"><span class="icobox c-ro">${ic('wifi-off')}</span><h3>Document non chargé</h3><p>${isNetworkError(err) ? 'Vous êtes hors connexion et ce document n’est pas enregistré sur l’appareil.' : friendly(err)}</p></div>`);
  }
}

async function renderPdf(ctx, view, blob, resId) {
  const lib = await loadPdf();
  const data = new Uint8Array(await blob.arrayBuffer());
  const doc = await lib.getDocument({ data, isEvalSupported: false }).promise;
  ctx.onLeave(() => doc.destroy());
  const hist = (await D.q(`hist1:${resId}`, () => db.from('reading_history').select('last_page').eq('user_id', S.user.id).eq('resource_id', resId).maybeSingle()));
  let n = Math.min(Math.max(1, hist?.last_page || 1), doc.numPages); let task = null;
  mount(view, html`<div class="row wrap" style="justify-content:center"><button class="btn small icon" id="pv" aria-label="Page précédente">${ic('arrow-left')}</button>
    <span class="small">Page <input id="pg" class="input" type="number" min="1" max="${doc.numPages}" value="${n}" style="width:4.75rem;min-height:2.25rem;display:inline-block;padding:0.25rem 0.5rem;text-align:center" aria-label="Numéro de page"> sur ${doc.numPages}</span>
    <button class="btn small icon" id="nx" aria-label="Page suivante">${ic('chevron-right')}</button></div><canvas id="cv" aria-label="Page du document"></canvas>`);
  const cv = view.querySelector('#cv'); const pg = view.querySelector('#pg');
  const save = debounce(() => db.from('reading_history').upsert({ user_id: S.user.id, resource_id: resId, school_id: schoolId(), last_page: n, last_read_at: new Date().toISOString() }).then(() => {}), 800);
  const show = async (k) => {
    n = Math.min(Math.max(1, k), doc.numPages); pg.value = n;
    try { task?.cancel(); } catch { /* ignoré */ }
    const page = await doc.getPage(n);
    const w = Math.min(view.clientWidth || 700, 900); const base = page.getViewport({ scale: 1 });
    const scale = (w / base.width) * Math.min(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale });
    cv.width = vp.width; cv.height = vp.height; cv.style.width = `${vp.width / Math.min(window.devicePixelRatio || 1, 2)}px`;
    task = page.render({ canvasContext: cv.getContext('2d'), viewport: vp });
    try { await task.promise; } catch { return; }
    save();
  };
  view.querySelector('#pv').addEventListener('click', () => show(n - 1));
  view.querySelector('#nx').addEventListener('click', () => show(n + 1));
  pg.addEventListener('change', () => show(parseInt(pg.value, 10) || 1));
  const key = (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight') show(n + 1); if (e.key === 'ArrowLeft') show(n - 1); };
  document.addEventListener('keydown', key); ctx.onLeave(() => document.removeEventListener('keydown', key));
  await show(n);
}
