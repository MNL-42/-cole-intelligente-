// Fil de discussion commun au SOS et à la messagerie.
// Un message n'est affiché comme envoyé que lorsque le serveur l'a confirmé : avant, il reste « en attente d'envoi ».
import { db } from '../supabase.js';
import { S, schoolId } from '../auth.js';
import * as D from '../data.js';
import { html, ic, mount, uid, toast, dTime, dLong, size, debounce, sheet } from '../ui.js';
import { friendly } from '../errors.js';
import * as F from '../files.js';
import * as local from '../offline.js';
import { live } from '../live.js';

const MAX_CHARS = 6000;

function attachment(a) {
  if (!a?.name && !a?.path) return '';
  const label = a.name || 'Fichier';
  if (a.path && F.isImage(a.mime, a.name)) {
    return html`<button type="button" class="attach photo" data-open="${a.path}" aria-label="Agrandir la photo ${label}"><img data-path="${a.path}" alt="${label}" width="260" height="180" style="background:var(--surface-2)"></button>`;
  }
  const kind = /^video\//.test(a.mime || '') ? 'video' : /^image\//.test(a.mime || '') ? 'image' : 'file-text';
  return html`<button type="button" class="attach" ${a.path ? '' : 'disabled'} data-open="${a.path || ''}" data-name="${label}"><span class="icobox s c-bl">${ic(kind)}</span><span class="grow ellipsis"><b>${label}</b>${a.size ? html`<br><small class="muted">${size(a.size)}</small>` : ''}</span>${a.path ? ic('download') : ''}</button>`;
}

function bubble(m) {
  const state = m.state === 'failed' ? 'failed' : m.state === 'pending' ? 'pending' : '';
  return html`<div class="bubble ${m.mine ? 'me' : ''} ${state}" data-id="${m.id}">
    ${m.who && !m.mine ? html`<div class="who">${m.who}</div>` : ''}
    ${attachment(m.att)}
    ${m.body ? html`<div class="pre">${m.body}</div>` : ''}
    <div class="meta">
      ${m.state === 'failed' ? html`<span>Échec de l’envoi</span><button type="button" class="btn ghost small" data-retry style="min-height:1.625rem;padding:0 0.5rem">Réessayer</button><button type="button" class="btn ghost small" data-drop style="min-height:1.625rem;padding:0 0.5rem">Supprimer</button>`
        : m.state === 'pending' ? html`<span>En attente d’envoi</span>${ic('clock')}`
        : html`<span>${dTime(m.at)}</span>${m.mine && m.showRead ? html`<span class="${m.read ? 'read' : ''}" title="${m.read ? 'Lu' : 'Envoyé'}">${ic(m.read ? 'check-check' : 'check')}</span>` : ''}`}
    </div></div>`;
}

// cfg : { host, table, fk, id, outType, canSend, showRead, who(senderId), onRows(rows), emptyText, draftKey }
export function thread(ctx, cfg) {
  const meId = S.user.id;
  mount(cfg.host, html`<div class="chat" id="chat" aria-live="polite" aria-relevant="additions"></div>
    ${cfg.canSend ? html`<form class="composer" id="cf" novalidate>
      <label class="btn icon" for="cfile" aria-label="Joindre un fichier ou une photo" style="cursor:pointer">${ic('paperclip')}<input id="cfile" type="file" accept="image/*,application/pdf,video/*,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt" hidden></label>
      <div class="grow col" style="gap:0.375rem;min-width:0"><div id="chosen" class="small" hidden></div><textarea id="ta" class="input" rows="1" maxlength="${MAX_CHARS}" placeholder="Écrire un message…" aria-label="Votre message"></textarea></div>
      <button class="btn primary icon" type="submit" aria-label="Envoyer">${ic('send')}</button></form>`
      : html`<div class="banner info">${ic('info')}${cfg.readOnlyText || 'Vous ne pouvez pas répondre dans cette discussion.'}</div>`}`);
  const chat = cfg.host.querySelector('#chat');
  let sig = ''; let first = true; let chosen = null; let rows = []; let dead = false;
  ctx.onLeave(() => { dead = true; });

  async function load() {
    try { rows = await D.q(`thread:${cfg.table}:${cfg.id}`, () => db.from(cfg.table).select('*').eq(cfg.fk, cfg.id).order('created_at').limit(300)); }
    catch (e) { if (!rows.length) throw e; }
    return rows;
  }
  async function refresh(force = false) {
    if (dead || !ctx.alive()) return;
    const data = await load();
    const pend = await local.pending((it) => it.type === cfg.outType && it.payload?.[cfg.fk] === cfg.id);
    const have = new Set(data.map((r) => r.id));
    const items = [
      ...data.map((r) => ({ id: r.id, mine: r.sender_id === meId, who: cfg.who?.(r.sender_id), body: r.body, at: r.created_at, read: !!r.read_at, showRead: cfg.showRead, att: r.attachment_path ? { path: r.attachment_path, name: r.attachment_name, mime: r.attachment_mime } : null })),
      ...pend.filter((p) => !have.has(p.id)).map((p) => ({ id: p.id, mine: true, body: p.payload.body, at: p.at, state: p.state === 'failed' ? 'failed' : 'pending', att: p.payload.file ? { name: p.payload.file_name, mime: p.payload.mime, size: p.payload.file.size } : null })),
    ];
    const next = items.map((i) => `${i.id}${i.read ? 'r' : ''}${i.state || ''}`).join('|');
    if (!force && next === sig) { cfg.onRows?.(data); return; }
    sig = next;
    const nearBottom = first || (document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 220);
    let day = '';
    mount(chat, items.length ? html`${items.map((i) => { const d = new Date(i.at).toDateString(); const sep = d !== day ? html`<div class="daysep">${dLong(i.at)}</div>` : ''; day = d; return html`${sep}${bubble(i)}`; })}`
      : html`<div class="empty"><p>${cfg.emptyText || 'Aucun message pour l’instant.'}</p></div>`);
    hydrate();
    if (nearBottom && items.length) requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: first ? 'auto' : 'smooth' }));
    first = false;
    cfg.onRows?.(data);
  }
  function hydrate() {
    chat.querySelectorAll('img[data-path]:not([data-ok])').forEach((img) => {
      img.dataset.ok = '1';
      F.signedUrl(img.dataset.path).then((u) => { img.src = u; }).catch(() => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'muted small', textContent: 'Photo indisponible hors connexion' })); });
    });
  }

  chat.addEventListener('click', async (e) => {
    const open = e.target.closest('[data-open]');
    if (open && open.dataset.open) {
      const path = open.dataset.open; const img = open.querySelector('img');
      try {
        if (img) { const u = await F.signedUrl(path); const s = sheet(html`<img src="${u}" alt="Photo agrandie" style="width:100%;border-radius:0.75rem"><button class="btn block" data-close>Fermer</button>`, { label: 'Photo' }); s.el.focus?.(); }
        else await F.openFile(path, open.dataset.name || 'fichier');
      } catch (err) { toast(friendly(err), 'bad'); }
      return;
    }
    if (e.target.closest('[data-retry]')) { await local.retryFailed(); toast('Nouvel essai d’envoi…'); }
    const drop = e.target.closest('[data-drop]');
    if (drop) { await local.discard(drop.closest('[data-id]').dataset.id); refresh(true); }
  });

  if (cfg.canSend) {
    const form = cfg.host.querySelector('#cf'); const ta = form.querySelector('#ta'); const fileIn = form.querySelector('#cfile'); const chip = form.querySelector('#chosen');
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; };
    const draft = cfg.draftKey || `draft:${cfg.table}:${cfg.id}`;
    local.loadDraft(draft).then((v) => { if (v && !ta.value) { ta.value = v; grow(); } });
    ta.addEventListener('input', () => { grow(); saveDraft(); });
    const saveDraft = debounce(() => { ta.value ? local.saveDraft(draft, ta.value) : local.dropDraft(draft); }, 400);
    const showChosen = () => { chip.hidden = !chosen; if (chosen) mount(chip, html`${ic('paperclip')} ${chosen.name} <button type="button" class="btn ghost small" id="rm" aria-label="Retirer le fichier" style="min-height:1.625rem;padding:0 0.375rem">${ic('x')}</button>`); };
    chip.addEventListener('click', (e) => { if (e.target.closest('#rm')) { chosen = null; fileIn.value = ''; showChosen(); } });
    fileIn.addEventListener('change', () => { chosen = fileIn.files[0] || null; showChosen(); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); form.requestSubmit(); } });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = ta.value.trim();
      if (!body && !chosen) return;
      const btn = form.querySelector('[type=submit]'); if (btn.classList.contains('busy')) return;
      btn.classList.add('busy');
      try {
        const file = chosen ? await F.prepare(chosen) : null;
        const id = uid();
        await local.queue(cfg.outType, id, { school_id: schoolId(), [cfg.fk]: cfg.id, sender_id: meId, body, file, file_name: file?.name, mime: file?.type });
        ta.value = ''; grow(); chosen = null; fileIn.value = ''; showChosen(); local.dropDraft(draft);
        refresh(true);
      } catch (err) { toast(friendly(err), 'bad'); } finally { btn.classList.remove('busy'); }
    });
  }

  const offLive = live(cfg.table, `${cfg.fk}=eq.${cfg.id}`, () => refresh(), { poll: 8000 });
  const offOut = local.onOutbox(() => refresh());
  ctx.onLeave(() => { offLive(); offOut(); });
  return { refresh, first: () => refresh(true) };
}
