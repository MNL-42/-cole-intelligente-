// Partage : feuille de partage du téléphone si elle existe, sinon WhatsApp (très utilisé en RDC).
export async function share({ title = '', text = '', url = '' }) {
  try { if (navigator.share) { await navigator.share({ title, text, url }); return true; } } catch (e) { if (e?.name === 'AbortError') return false; }
  const msg = encodeURIComponent(url ? `${text}\n${url}` : text);
  window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
  return true;
}
