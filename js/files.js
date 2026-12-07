// Fichiers : envoi (avec compression des photos), liens temporaires, téléchargement hors connexion.
import { db } from './supabase.js';
import { slug, uid } from './ui.js';
import * as local from './offline.js';

export const BUCKET = 'school-files';
export const MAX_BYTES = 25 * 1024 * 1024;
const IMG = /^image\/(jpeg|png|webp)$/;

// Réduit les photos (téléphone : 5 à 12 Mo) avant l'envoi, pour les réseaux faibles.
export async function prepare(file, { maxSide = 1600, quality = 0.82 } = {}) {
  if (!file) return null;
  if (file.size > MAX_BYTES) throw new Error('payload too large');
  if (!IMG.test(file.type) || file.size < 350 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}

// Chemin : école/genre/référence/auteur/nom (voir les règles de stockage de la base)
export const pathFor = (school, kind, ref, user, name) => `${school}/${kind}/${ref}/${user}/${uid().slice(0, 8)}-${slug(name)}`;

export async function upload(path, file) {
  const { error } = await db.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false, cacheControl: '3600' });
  if (error && !/already exists|Duplicate/i.test(error.message || '')) throw error;
  return path;
}
export async function remove(paths) {
  const list = [].concat(paths).filter(Boolean);
  if (list.length) await db.storage.from(BUCKET).remove(list).catch(() => {});
}

const urlCache = new Map();
export async function signedUrl(path, seconds = 3600) {
  const hit = urlCache.get(path);
  if (hit && hit.exp > Date.now() + 30000) return hit.url;
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, seconds);
  if (error) throw error;
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + seconds * 1000 });
  return data.signedUrl;
}

// Document enregistré sur l'appareil : lisible sans connexion.
export const savedKey = (path) => `doc:${path}`;
export const getSaved = (path) => local.get('docs', savedKey(path));
export const isSaved = async (path) => !!(await getSaved(path));
export async function saveOffline(path, meta = {}) {
  const url = await signedUrl(path, 600);
  const res = await fetch(url); if (!res.ok) throw new Error('telechargement');
  const blob = await res.blob();
  await local.put('docs', savedKey(path), { blob, meta, at: Date.now(), size: blob.size });
  return blob;
}
export const unsave = (path) => local.del('docs', savedKey(path));
export const listSaved = async () => (await local.all('docs')).map((r) => ({ path: r.key.replace(/^doc:/, ''), ...r.value }));

// Renvoie un Blob : la copie locale si elle existe, sinon le téléchargement.
export async function blobOf(path) {
  const s = await getSaved(path);
  if (s?.blob) return s.blob;
  const res = await fetch(await signedUrl(path, 900));
  if (!res.ok) throw new Error('telechargement');
  return res.blob();
}
export async function openFile(path, name = 'document') {
  const blob = await blobOf(path);
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
export const isImage = (mime = '', name = '') => /^image\//.test(mime) || /\.(jpe?g|png|webp|gif)$/i.test(name);
export const isPdf = (mime = '', name = '') => mime === 'application/pdf' || /\.pdf$/i.test(name);
