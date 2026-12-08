// Outils d'interface : gabarits sécurisés, formats, fenêtres, messages.
import { iconSvg } from './icons.js';

// ---------- Gabarits : tout texte inséré est échappé, sauf le contenu marqué « raw » ----------
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(String(s ?? ''));
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function part(v) {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}
export function html(strings, ...vals) {
  let out = '';
  // Un booléen dans un attribut d'état ARIA s'écrit « true » ou « false » (ailleurs, un booléen n'écrit rien : c'est le cas des conditions).
  const ariaState = /aria-(?:selected|pressed|checked|expanded)="$/;
  strings.forEach((s, i) => {
    out += s;
    if (i < vals.length) out += typeof vals[i] === 'boolean' && ariaState.test(s) ? String(vals[i]) : part(vals[i]);
  });
  return new Raw(out);
}
export const ic = (name, cls = '') => raw(iconSvg(name, cls));

// Texte riche très simple et sûr : paragraphes, listes « - », titres « ## », **gras**.
export function rich(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  const out = []; let list = null;
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const close = () => { if (list) { out.push(list === 'ul' ? '</ul>' : '</ol>'); list = null; } };
  for (const l of lines) {
    const t = l.trim();
    if (!t) { close(); continue; }
    let m;
    if ((m = t.match(/^#{1,3}\s+(.*)$/))) { close(); out.push(`<h4>${inline(m[1])}</h4>`); }
    else if ((m = t.match(/^[-•*]\s+(.*)$/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = t.match(/^\d+[.)]\s+(.*)$/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else { close(); out.push(`<p>${inline(t)}</p>`); }
  }
  close();
  return raw(out.join(''));
}
export function bullets(text, cls = 'keypoints') {
  const items = String(text ?? '').split('\n').map((s) => s.replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean);
  if (!items.length) return raw('');
  return html`<ul class="${cls}">${items.map((i) => html`<li>${i}</li>`)}</ul>`;
}

// ---------- Sélecteurs ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function mount(el, tpl) { el.innerHTML = String(tpl); return el; }
export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Dates et nombres (français, fuseau de l'appareil) ----------
const f = (opts) => new Intl.DateTimeFormat('fr-FR', opts);
const fDate = f({ day: 'numeric', month: 'short', year: 'numeric' });
const fDateLong = f({ weekday: 'long', day: 'numeric', month: 'long' });
const fTime = f({ hour: '2-digit', minute: '2-digit' });
const fDay = f({ day: 'numeric', month: 'short' });
export const dDate = (d) => (d ? fDate.format(new Date(d)) : '');
export const dDay = (d) => (d ? fDay.format(new Date(d)) : '');
export const dLong = (d) => (d ? fDateLong.format(new Date(d)) : '');
export const dTime = (d) => (d ? fTime.format(new Date(d)) : '');
export const dDateTime = (d) => (d ? `${fDay.format(new Date(d))}, ${fTime.format(new Date(d))}` : '');
export function dRel(d) {
  if (!d) return '';
  const t = new Date(d); const diff = (Date.now() - t.getTime()) / 1000;
  if (diff < 60) return 'à l’instant';
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  const same = new Date().toDateString() === t.toDateString();
  if (same) return `aujourd’hui, ${fTime.format(t)}`;
  const hier = new Date(Date.now() - 864e5).toDateString() === t.toDateString();
  if (hier) return `hier, ${fTime.format(t)}`;
  return dDateTime(t);
}
export function dueIn(d) {
  const ms = new Date(d).getTime() - Date.now();
  const days = Math.ceil(ms / 864e5);
  if (ms < 0) return { txt: 'Date dépassée', cls: 'bad' };
  if (days <= 1) return { txt: ms < 36e5 * 24 ? `Aujourd’hui, ${dTime(d)}` : 'Demain', cls: 'warn' };
  if (days <= 3) return { txt: `Dans ${days} jours`, cls: 'warn' };
  return { txt: `Pour le ${dDay(d)}`, cls: '' };
}
export const nf = (n, digits = 0) => (n === null || n === undefined || isNaN(n) ? '–' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits }).format(n));
export function size(n) {
  if (!n) return '';
  if (n < 1024) return `${n} o`;
  if (n < 1048576) return `${Math.round(n / 1024)} Ko`;
  return `${(n / 1048576).toFixed(1).replace('.', ',')} Mo`;
}
export const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('') || '?';
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';
export const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
export function slug(s) { return String(s || 'fichier').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'fichier'; }
export function grade(score, max) { return `${nf(score, 2)} / ${nf(max)}`; }
export function on20(score, max) { return max ? (score / max) * 20 : 0; }

// ---------- Composants ----------
export function avatar(p, cls = '', url = '') {
  const name = p?.full_name || p?.name || '';
  if (!url && p?.avatar_path) return html`<span class="avatar ${cls}" aria-hidden="true" data-av="${p.avatar_path}">${initials(name)}</span>`;
  return url ? html`<span class="avatar ${cls}"><img src="${url}" alt="" loading="lazy"></span>` : html`<span class="avatar ${cls}" aria-hidden="true">${initials(name)}</span>`;
}
export const empty = (icon, title, text = '', action = '') => html`<div class="empty"><span class="icobox c-tq">${ic(icon)}</span><h3>${title}</h3>${text ? html`<p>${text}</p>` : ''}${action}</div>`;
export const skeleton = (n = 3) => html`<div class="col" aria-busy="true" aria-label="Chargement">${Array.from({ length: n }, () => html`<div class="skeleton" style="height:4rem"></div>`)}</div>`;
export const progress = (v, cls = '') => html`<div class="progress ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v)}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div>`;
export const badge = (txt, kind = '') => html`<span class="badge ${kind}">${txt}</span>`;
export const subjectIcon = (name = '') => {
  const n = name.toLowerCase();
  if (/math|calcul|alg|géom/.test(n)) return ['calculator', 'c-bl'];
  if (/phys/.test(n)) return ['atom', 'c-vi'];
  if (/chim/.test(n)) return ['flask-conical', 'c-em'];
  if (/fran|lettre|rédac|dict|gramm/.test(n)) return ['book-open', 'c-or'];
  if (/hist|géo|geo|civi|social/.test(n)) return ['globe', 'c-tq'];
  if (/info|techn|numér/.test(n)) return ['monitor', 'c-bl'];
  if (/angl|lang|swah|ling|lingala|kikongo|tshiluba/.test(n)) return ['languages', 'c-ro'];
  if (/bio|scien|sv|nature/.test(n)) return ['sprout', 'c-em'];
  if (/art|dess|mus/.test(n)) return ['palette', 'c-vi'];
  if (/sport|eps|éduc/.test(n)) return ['dumbbell', 'c-or'];
  return ['book', 'c-tq'];
};

// ---------- Messages passagers ----------
export function toast(text, kind = '') {
  const box = $('#toasts'); if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`; el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
  el.innerHTML = String(html`${ic(kind === 'bad' ? 'circle-alert' : kind === 'ok' ? 'circle-check' : 'info')}<span>${text}</span>`);
  box.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 320); }, kind === 'bad' ? 5200 : 3200);
}

// ---------- Feuille modale ----------
export function sheet(content, { onClose, label = '' } = {}) {
  const host = $('#overlay');
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const box = document.createElement('div');
  box.className = 'sheet'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); if (label) box.setAttribute('aria-label', label);
  box.innerHTML = String(html`<div class="grab"></div>${content}`);
  scrim.appendChild(box); host.appendChild(scrim); host.style.pointerEvents = 'auto';
  const prev = document.activeElement;
  document.body.style.overflow = 'hidden';
  const close = (val) => {
    scrim.remove(); document.body.style.overflow = '';
    if (!host.children.length) host.style.pointerEvents = 'none';
    document.removeEventListener('keydown', key);
    prev?.focus?.(); onClose?.(val);
  };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
  box.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  (box.querySelector('[autofocus], input, textarea, select, button') || box).focus?.();
  return { el: box, close };
}
export function confirmBox({ title, text = '', ok = 'Confirmer', cancel = 'Annuler', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = sheet(html`<h2>${title}</h2>${text ? html`<p class="muted">${text}</p>` : ''}
      <div class="row wrap" style="justify-content:flex-end"><button class="btn" data-close>${cancel}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${ok}</button></div>`,
      { onClose: () => { if (!answered) resolve(false); } });
    s.el.querySelector('[data-ok]').addEventListener('click', () => { answered = true; s.close(); resolve(true); });
  });
}
export function pickBox({ title, options, text = '' }) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(html`<h2>${title}</h2>${text ? html`<p class="muted">${text}</p>` : ''}
      <div class="col">${options.map((o, i) => html`<button class="btn block" data-i="${i}">${o.label}</button>`)}</div>
      <button class="btn ghost block" data-close>Annuler</button>`, { onClose: () => { if (!done) resolve(null); } });
    s.el.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { done = true; s.close(); resolve(options[+b.dataset.i].value); } });
  });
}

// ---------- Boutons occupés ----------
export async function busy(btn, fn) {
  if (!btn) return fn();
  if (btn.classList.contains('busy')) return;
  btn.classList.add('busy');
  try { return await fn(); } finally { btn.classList.remove('busy'); }
}
export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'file') o[el.name] = el.files?.[0] || null;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = typeof el.value === 'string' ? el.value.trim() : el.value;
  }
  return o;
}
export function setFieldError(form, name, msg) {
  const el = form.elements[name]; if (!el) return;
  el.setAttribute('aria-invalid', 'true');
  let e = el.closest('.field')?.querySelector('.err');
  if (!e) { e = document.createElement('div'); e.className = 'err'; el.closest('.field')?.appendChild(e); }
  e.textContent = msg;
}
export function clearErrors(form) {
  form.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  form.querySelectorAll('.err').forEach((e) => e.remove());
}
export const toInputDateTime = (d) => { const t = new Date(d); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 16); };
export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
export const csvLine = (cells) => cells.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';');

// Thème : sombre par défaut, clair en option (mémorisé sur l'appareil).
export function applyTheme(t) {
  if (t) document.documentElement.setAttribute('data-theme', t); else document.documentElement.removeAttribute('data-theme');
  try { t ? localStorage.setItem('ei.theme', t) : localStorage.removeItem('ei.theme'); } catch { /* ignoré */ }
}

// Drapeau de la RDC (décoratif ; dessiné en SVG dans assets/icons/drc-flag.svg).
export const flag = (cls = '') => html`<img class="flag ${cls}" src="assets/icons/drc-flag.svg" alt="" width="24" height="18">`;
