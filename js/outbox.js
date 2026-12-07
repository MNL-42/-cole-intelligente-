// Envois en attente : une action reste « en attente d'envoi » tant que le serveur ne l'a pas confirmée.
// Chaque élément porte son propre identifiant : si la réponse du serveur se perd, le nouvel essai ne crée pas de doublon.
import { db } from './supabase.js';
import { registerOutbox } from './offline.js';
import { upload, pathFor } from './files.js';

async function insertOnce(table, row) {
  const { error } = await db.from(table).insert(row);
  if (error && error.code !== '23505') throw error;
}

export function registerOutboxHandlers() {
  registerOutbox('message', async ({ id, payload: p }) => {
    let att = {};
    if (p.file) { const path = pathFor(p.school_id, 'messages', p.conversation_id, p.sender_id, p.file_name); await upload(path, p.file); att = { attachment_path: path, attachment_name: p.file_name, attachment_mime: p.mime }; }
    await insertOnce('messages', { id, school_id: p.school_id, conversation_id: p.conversation_id, sender_id: p.sender_id, body: p.body || '', ...att });
  });

  registerOutbox('sos_message', async ({ id, payload: p }) => {
    let att = {};
    if (p.file) { const path = pathFor(p.school_id, 'sos', p.sos_id, p.sender_id, p.file_name); await upload(path, p.file); att = { attachment_path: path, attachment_name: p.file_name, attachment_mime: p.mime }; }
    await insertOnce('sos_messages', { id, school_id: p.school_id, sos_id: p.sos_id, sender_id: p.sender_id, body: p.body || '', ...att });
  });

  registerOutbox('sos_request', async ({ id, payload: p }) => {
    await insertOnce('sos_requests', { id, school_id: p.school_id, student_id: p.student_id, teacher_id: p.teacher_id, class_id: p.class_id, subject_id: p.subject_id, description: p.description });
    for (const [i, f] of (p.files || []).entries()) {
      const path = pathFor(p.school_id, 'sos', id, p.student_id, f.name);
      await upload(path, f.blob);
      await insertOnce('sos_messages', { id: p.message_ids[i], school_id: p.school_id, sos_id: id, sender_id: p.student_id, body: '', attachment_path: path, attachment_name: f.name, attachment_mime: f.mime });
    }
  });

  registerOutbox('submission', async ({ payload: p }) => {
    let file = {};
    if (p.file) { const path = pathFor(p.school_id, 'submissions', p.assignment_id, p.student_id, p.file_name); await upload(path, p.file); file = { file_path: path, file_name: p.file_name }; }
    const { error } = await db.from('submissions').upsert({ school_id: p.school_id, assignment_id: p.assignment_id, student_id: p.student_id, body: p.body || '', ...file }, { onConflict: 'assignment_id,student_id' });
    if (error) throw error;
  });
}
