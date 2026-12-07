// Temps réel : écoute des changements via Supabase Realtime, avec relève par interrogation régulière
// quand la connexion temps réel n'est pas disponible (réseau faible, pare-feu...).
import { db } from './supabase.js';

let seq = 0;
export function live(table, filter, onEvent, { poll = 25000 } = {}) {
  let ch = null; let timer = null; let ok = false; let dead = false;
  const tick = () => { if (!dead && document.visibilityState === 'visible' && navigator.onLine !== false) onEvent({ poll: true }); };
  const startPoll = () => { if (!timer && !dead) timer = setInterval(tick, poll); };
  const stopPoll = () => { clearInterval(timer); timer = null; };
  try {
    const cfg = { event: '*', schema: 'public', table }; if (filter) cfg.filter = filter;
    ch = db.channel(`ei-${table}-${++seq}`).on('postgres_changes', cfg, (p) => { if (!dead) onEvent(p); })
      .subscribe((status) => {
        if (dead) return;
        if (status === 'SUBSCRIBED') { ok = true; stopPoll(); }
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') { ok = false; startPoll(); }
      });
  } catch { startPoll(); }
  const guard = setTimeout(() => { if (!ok) startPoll(); }, 6000);
  const back = () => { if (navigator.onLine !== false && !dead) tick(); };
  window.addEventListener('online', back);
  document.addEventListener('visibilitychange', back);
  return () => {
    dead = true; clearTimeout(guard); stopPoll();
    window.removeEventListener('online', back); document.removeEventListener('visibilitychange', back);
    if (ch) db.removeChannel(ch).catch?.(() => {});
  };
}
