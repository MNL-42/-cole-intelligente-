// Page d'accueil : chaque rôle a son propre tableau de bord.
import { role } from './auth.js';

export async function home(ctx) {
  const r = role();
  if (r === 'student') return (await import('./student/home.js')).dashboard(ctx);
  if (r === 'teacher') return (await import('./teacher/home.js')).dashboard(ctx);
  if (r === 'school_admin') return (await import('./admin/manage.js')).dashboard(ctx);
  if (r === 'parent') return (await import('./parent/home.js')).dashboard(ctx);
}
