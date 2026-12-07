// Accès aux données communes (avec copie locale pour la lecture hors connexion).
import { db } from './supabase.js';
import { S, schoolId, role } from './auth.js';
import { cached } from './offline.js';

const key = (n) => `${schoolId()}:${S.user.id}:${n}`;
export const q = (name, run) => cached(key(name), run);

export const classes = () => q('classes', () => db.from('classes').select('*').eq('school_id', schoolId()).order('name'));
export const subjects = () => q('subjects', () => db.from('subjects').select('*').eq('school_id', schoolId()).order('name'));

// Classes de l'utilisateur : élève = ses classes ; professeur = classes attribuées ; administration = toutes.
export async function myClasses() {
  const r = role();
  if (r === 'student') {
    const rows = await q('my-classes', () => db.from('class_members').select('class_id, classes(*)').eq('student_id', S.user.id).eq('school_id', schoolId()));
    return rows.map((x) => x.classes).filter(Boolean);
  }
  if (r === 'teacher') {
    const rows = await teacherLinks(S.user.id);
    const seen = new Map(); rows.forEach((x) => x.classes && seen.set(x.class_id, x.classes));
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  return classes();
}
export const teacherLinks = (teacher) => q(`links:${teacher || 'all'}`, () => {
  let b = db.from('teacher_assignments').select('*, classes(id,name,level), subjects(id,name,color), profiles!teacher_assignments_teacher_profile(full_name, avatar_path)').eq('school_id', schoolId());
  if (teacher) b = b.eq('teacher_id', teacher);
  return b;
});
export const classIds = async () => (await myClasses()).map((c) => c.id);

export async function lessonStats() {
  const ids = await classIds();
  if (!ids.length) return { total: 0, done: 0, lessons: [] };
  const courses = await q('courses-lessons', () => db.from('courses').select('id, title, class_id, subject_id, created_at, subjects(name,color), lessons(id, title, position, chapter)').in('class_id', ids).eq('published', true));
  const done = await q('progress', () => db.from('lesson_progress').select('lesson_id, completed_at').eq('student_id', S.user.id));
  const doneSet = new Set(done.map((d) => d.lesson_id));
  const all = courses.flatMap((c) => (c.lessons || []).map((l) => ({ ...l, course: c })));
  return { total: all.length, done: all.filter((l) => doneSet.has(l.id)).length, doneSet, lessons: all, courses };
}

export const nameOf = (p) => p?.full_name || 'Utilisateur';
export const weekday = () => ((new Date().getDay() + 6) % 7) + 1; // 1 = lundi … 7 = dimanche

// Combinaisons classe + matière + professeur utilisables pour créer un devoir, un quiz, etc.
export async function pairs() {
  const links = await teacherLinks(role() === 'teacher' ? S.user.id : undefined);
  return links.map((l) => ({ id: l.id, class_id: l.class_id, subject_id: l.subject_id, teacher_id: l.teacher_id, label: `${l.subjects?.name} — ${l.classes?.name}${role() === 'school_admin' ? ` (${l.profiles?.full_name || ''})` : ''}` }));
}
// Élèves d'une classe (avec nom).
export const classStudents = (classId) => q(`cstud:${classId}`, () => db.from('class_members').select('student_id, profiles!class_members_student_profile(full_name, avatar_path)').eq('class_id', classId).eq('school_id', schoolId()));
