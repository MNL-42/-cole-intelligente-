// Point d'entrée : démarre la session, déclare les pages (chargées à la demande) et lance le routeur.
import * as A from './auth.js';
import { S, role, store } from './auth.js';
import { route, setGuard, setRenderer, setNotFound, start, go } from './router.js';
import * as L from './layout.js';
import * as N from './notifications.js';
import { loadImages } from './images.js';
import { homeFor } from './permissions.js';
import { html, ic, mount, toast } from './ui.js';
import { registerOutboxHandlers } from './outbox.js';
import * as local from './offline.js';
import { initDisplay } from './display.js';
import { initAvatars } from './avatars.js';
initDisplay();
initAvatars();

const PUBLIC = ['/bienvenue', '/connexion', '/inscription', '/mot-de-passe', '/verifier-email'];
const NO_SCHOOL = ['/rejoindre', '/nouvelle-ecole', '/attente', '/profil'];
const PENDING_SCHOOL = ['/ecole-attente', '/rejoindre', '/profil', '/notifications'];

// Une page = un module chargé seulement quand on en a besoin (économise les données mobiles).
const page = (mod, fn, opts = {}) => (ctx) => import(mod).then((m) => m[fn](ctx));
const S_ = ['student'], T_ = ['teacher'], AD = ['school_admin'], PA = ['parent'], SU = ['super'];
const STAFF = ['teacher', 'school_admin'], ALL = ['student', 'teacher', 'school_admin', 'parent'];

function def(p, mod, fn, opts) { route(p, page(mod, fn), opts); }

// Pages publiques et d'inscription
route('/bienvenue', (c) => import('./onboarding.js').then((m) => m.welcome(c)), { shell: false });
route('/connexion', (c) => import('./onboarding.js').then((m) => m.login(c)), { shell: false });
route('/inscription', (c) => import('./onboarding.js').then((m) => m.signup(c)), { shell: false });
route('/verifier-email', (c) => import('./onboarding.js').then((m) => m.verifyEmail(c)), { shell: false });
route('/mot-de-passe', (c) => import('./onboarding.js').then((m) => m.forgot(c)), { shell: false });
route('/nouveau-mot-de-passe', (c) => import('./onboarding.js').then((m) => m.newPassword(c)), { shell: false });
route('/rejoindre', (c) => import('./onboarding.js').then((m) => m.join(c)), { shell: false });
route('/nouvelle-ecole', (c) => import('./onboarding.js').then((m) => m.newSchool(c)), { shell: false });
route('/attente', (c) => import('./onboarding.js').then((m) => m.waiting(c)), { shell: false });
route('/ecole-attente', (c) => import('./onboarding.js').then((m) => m.schoolWaiting(c)), { shell: false });

// Pages de l'application (avec menu)
def('/accueil', './home.js', 'home', { shell: true, roles: ALL });
def('/notifications', './notifications.js', 'page', { shell: true, roles: [...ALL, 'super'] });
def('/profil', './profile.js', 'profile', { shell: true, roles: [...ALL, 'super'] });
def('/annonces', './shared/announcements.js', 'list', { shell: true, roles: ALL });
def('/emploi-du-temps', './shared/timetable.js', 'view', { shell: true, roles: ALL });
def('/cours', './shared/courses.js', 'list', { shell: true, roles: ['student', 'teacher', 'school_admin'] });
def('/cours/nouveau', './teacher/course-edit.js', 'editCourse', { shell: true, roles: STAFF });
def('/cours/:id/modifier', './teacher/course-edit.js', 'editCourse', { shell: true, roles: STAFF });
def('/cours/:id', './shared/courses.js', 'detail', { shell: true, roles: ['student', 'teacher', 'school_admin'] });
def('/lecon/nouvelle/:course', './teacher/course-edit.js', 'editLesson', { shell: true, roles: STAFF });
def('/lecon/:id/modifier', './teacher/course-edit.js', 'editLesson', { shell: true, roles: STAFF });
def('/lecon/:id', './shared/lesson.js', 'view', { shell: true, roles: ['student', 'teacher', 'school_admin'] });
def('/bibliotheque', './shared/library.js', 'list', { shell: true, roles: ALL });
def('/lire/:id', './shared/library.js', 'reader', { shell: true, roles: ALL });
def('/sos', './shared/sos.js', 'home', { shell: true, roles: ['student', 'teacher'] });
def('/sos/nouveau', './shared/sos.js', 'create', { shell: true, roles: S_ });
def('/sos/:id', './shared/sos.js', 'thread', { shell: true, roles: ['student', 'teacher', 'school_admin'] });
def('/messages', './shared/messages.js', 'list', { shell: true, roles: ALL });
def('/messages/nouveau', './shared/messages.js', 'create', { shell: true, roles: ALL });
def('/messages/:id', './shared/messages.js', 'thread', { shell: true, roles: ALL });
def('/appel', './teacher/attendance.js', 'appel', { shell: true, roles: STAFF });
def('/devoirs', './shared/assignments.js', 'list', { shell: true, roles: [...STAFF, 'student'] });
def('/devoirs/nouveau', './teacher/assignment-edit.js', 'edit', { shell: true, roles: STAFF });
def('/devoirs/:id/modifier', './teacher/assignment-edit.js', 'edit', { shell: true, roles: STAFF });
def('/devoirs/:id', './shared/assignments.js', 'detail', { shell: true, roles: [...STAFF, 'student'] });
def('/quiz', './shared/quiz.js', 'list', { shell: true, roles: ['student', 'teacher', 'school_admin'] });
def('/quiz/nouveau', './teacher/quiz-edit.js', 'edit', { shell: true, roles: STAFF });
def('/quiz/:id/modifier', './teacher/quiz-edit.js', 'edit', { shell: true, roles: STAFF });
def('/quiz/:id/copies', './teacher/quiz-edit.js', 'attempts', { shell: true, roles: STAFF });
def('/quiz/:id', './shared/quiz.js', 'detail', { shell: true, roles: ['student', 'teacher', 'school_admin'] });
def('/progression', './shared/progress.js', 'mine', { shell: true, roles: S_ });
def('/suivi/:id', './shared/progress.js', 'child', { shell: true, roles: ['parent', 'teacher', 'school_admin', 'student'] });
def('/gestion', './admin/manage.js', 'home', { shell: true, roles: AD });
def('/gestion/membres', './admin/members.js', 'members', { shell: true, roles: AD });
def('/gestion/parents', './admin/members.js', 'parents', { shell: true, roles: AD });
def('/gestion/classes', './admin/structure.js', 'classes', { shell: true, roles: AD });
def('/gestion/classes/:id', './admin/structure.js', 'classDetail', { shell: true, roles: AD });
def('/gestion/matieres', './admin/structure.js', 'subjects', { shell: true, roles: AD });
def('/gestion/emploi', './admin/structure.js', 'timetable', { shell: true, roles: AD });
def('/gestion/ecole', './admin/manage.js', 'settings', { shell: true, roles: AD });
def('/gestion/stats', './admin/manage.js', 'stats', { shell: true, roles: AD });
def('/gestion/journal', './admin/manage.js', 'journal', { shell: true, roles: AD });
def('/super', './admin/super.js', 'home', { shell: true, roles: SU });
def('/super/ecole/:id', './admin/super.js', 'school', { shell: true, roles: SU });
def('/super/journal', './admin/super.js', 'journal', { shell: true, roles: SU });
setNotFound((ctx) => { mount(ctx.el, html`<div class="page narrow"><div class="empty"><span class="icobox c-or">${ic('circle-help')}</span><h3>Page introuvable</h3><p>Cette page n’existe pas ou a été déplacée.</p><a class="btn primary" href="#/accueil">Retour à l’accueil</a></div></div>`); });

const home = () => (!S.user ? '/connexion' : role() ? homeFor(role()) : A.waiting().length ? '/attente' : '/rejoindre');

setGuard((p, opts) => {
  if (!S.ready) return null;
  if (!S.user) return PUBLIC.includes(p) ? null : store.get('ei.vu') ? '/connexion' : '/bienvenue';
  if (S.recovery) return p === '/nouveau-mot-de-passe' ? null : '/nouveau-mot-de-passe';
  if (PUBLIC.includes(p) || p === '/' || p === '/nouveau-mot-de-passe') return home();
  const r = role();
  if (!r) {
    let intent = null; try { intent = JSON.parse(store.get('ei.intent') || 'null'); } catch { /* ignoré */ }
    if (NO_SCHOOL.includes(p)) { if (p === '/attente' && !A.waiting().length) return '/rejoindre'; return null; }
    return A.waiting().length ? '/attente' : intent?.newSchool ? '/nouvelle-ecole' : '/rejoindre';
  }
  if (r !== 'super' && S.current?.schools?.status !== 'active') return PENDING_SCHOOL.includes(p) ? null : '/ecole-attente';
  if (p === '/ecole-attente' || p === '/attente' || p === '/nouvelle-ecole') return home();
  if (opts.roles && !opts.roles.includes(r)) return home();
  return null;
});

setRenderer((opts) => {
  const appEl = document.getElementById('app');
  if (opts.shell && role()) {
    if (!L.isBuilt()) L.build();
    L.markActive(); L.top({});
    return document.getElementById('view');
  }
  if (!opts.shell) { L.destroy(); appEl.innerHTML = ''; appEl.hidden = false; return appEl; }
  return appEl;
});

// Quand le compte change (connexion, déconnexion, espace), on réévalue la page courante.
let last = '';
A.onChange(() => {
  const k = `${S.user?.id || ''}|${role() || ''}|${S.current?.id || ''}|${S.recovery}`;
  if (k === last || !S.ready) return;
  last = k;
  if (S.user) N.start(); else { N.stopAll(); L.destroy(); }
  if (document.getElementById('app')) { const h = location.hash; if (!S.user && !PUBLIC.includes(h.replace('#', '').split('?')[0])) go(store.get('ei.vu') ? '/connexion' : '/bienvenue', { replace: true }); else go(h.replace('#', '').split('?')[0] || home(), { replace: true }); }
});

window.addEventListener('online', () => { toast('Connexion rétablie.', 'ok'); });
window.addEventListener('offline', () => { toast('Vous êtes hors connexion : vos données déjà chargées restent disponibles.'); });

// Installation de l'application (Android / ordinateur)
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installPrompt = e; });

async function boot() {
  registerOutboxHandlers();
  await Promise.all([loadImages(), A.init()]);
  last = `${S.user?.id || ''}|${role() || ''}|${S.current?.id || ''}|${S.recovery}`;
  if (S.user) N.start();
  if (!location.hash || location.hash === '#' || location.hash === '#/') location.replace(`#${home() === '/connexion' && !store.get('ei.vu') ? '/bienvenue' : home()}`);
  start();
  const b = document.getElementById('boot'); b.classList.add('out'); setTimeout(() => b.remove(), 400);
  document.getElementById('app').hidden = false;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  local.sync();
}
boot().catch((e) => {
  console.error(e);
  const b = document.getElementById('boot');
  if (b) b.innerHTML = '<img src="assets/icons/logo.svg" alt="" width="64" height="64"><strong>Impossible de démarrer</strong><span>Vérifiez votre connexion puis rechargez la page.</span><button class="btn primary" onclick="location.reload()" style="margin-top:0.75rem">Recharger</button>';
});
