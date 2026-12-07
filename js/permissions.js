// Droits côté interface. Ils servent uniquement à n'afficher que ce qui est utile :
// la vraie protection est assurée par la base de données (règles RLS), jamais par ce fichier.
import { S, role, school } from './auth.js';

export const ROLES = {
  student: 'Élève', teacher: 'Professeur', school_admin: 'Administrateur', parent: 'Parent', super: 'Super administrateur',
};
export const roleLabel = (r) => ROLES[r] || r;
export const is = (...r) => r.includes(role());
export const isStaff = () => is('teacher', 'school_admin');
export const canMessage = () => {
  const r = role(); const sc = school();
  if (r === 'student') return !!sc?.students_can_message;
  if (r === 'parent') return !!sc?.parents_can_message_teachers;
  return r === 'teacher' || r === 'school_admin';
};

// Entrées de navigation : `bar` = barre du bas sur téléphone ; `more` = entrées supplémentaires du menu latéral.
const L = {
  accueil: ['/accueil', 'Accueil', 'house'], cours: ['/cours', 'Cours', 'book-open'], biblio: ['/bibliotheque', 'Bibliothèque', 'library'],
  sos: ['/sos', 'SOS', 'triangle-alert'], messages: ['/messages', 'Messages', 'message-circle'], profil: ['/profil', 'Profil', 'user'],
  devoirs: ['/devoirs', 'Devoirs', 'clipboard-list'], quiz: ['/quiz', 'Quiz', 'circle-help'], progression: ['/progression', 'Résultats', 'chart-column'],
  emploi: ['/emploi-du-temps', 'Emploi du temps', 'calendar-days'], annonces: ['/annonces', 'Annonces', 'megaphone'], appel: ['/appel', 'Appel', 'user-check'], gestion: ['/gestion', 'Gestion', 'sliders-horizontal'],
  etab: ['/super', 'Établissements', 'school'], journal: ['/super/journal', 'Journal', 'history'], classes: ['/gestion/classes', 'Classes', 'users'],
};
const pick = (...k) => k.map((x) => L[x]);
export function navFor(r) {
  switch (r) {
    case 'student': return { bar: pick('accueil', 'cours', 'biblio', 'sos', 'messages', 'profil'), more: pick('devoirs', 'quiz', 'progression', 'emploi', 'annonces') };
    case 'teacher': return { bar: pick('accueil', 'cours', 'sos', 'devoirs', 'messages', 'profil'), more: pick('appel', 'biblio', 'quiz', 'emploi', 'annonces') };
    case 'school_admin': return { bar: pick('accueil', 'gestion', 'biblio', 'annonces', 'messages', 'profil'), more: pick('appel', 'cours', 'devoirs', 'quiz', 'emploi') };
    case 'parent': return { bar: pick('accueil', 'annonces', 'messages', 'profil'), more: [] };
    case 'super': return { bar: pick('etab', 'journal', 'profil'), more: [] };
    default: return { bar: pick('profil'), more: [] };
  }
}
export const homeFor = (r) => (r === 'super' ? '/super' : '/accueil');
export const dark = () => S.mode === 'super';
