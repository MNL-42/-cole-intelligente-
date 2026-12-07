// Traduction des erreurs techniques en messages simples pour les utilisateurs.
const CODES = {
  ecole_indisponible: 'Cet établissement n’accepte pas encore d’inscriptions.',
  demande_deja_en_cours: 'Vous avez déjà une demande d’établissement en attente de validation.',
  non_connecte: 'Votre session a expiré. Reconnectez-vous.',
  interdit: 'Vous n’avez pas l’autorisation de faire cela.',
  compte_introuvable: 'Aucun compte ne correspond à cette adresse e-mail. La personne doit d’abord créer son compte.',
  reserve_au_fondateur: 'Seul le fondateur de l’école peut nommer ou retirer des administrateurs.',
  deja_membre: 'Cette personne est déjà membre de l’école avec un autre rôle (élève ou parent).',
  action_sur_soi: 'Vous ne pouvez pas modifier votre propre rôle.',
  role_invalide: 'Ce changement de rôle n’est pas possible pour cette personne.',
  membre_introuvable: 'Ce membre n’existe plus.',
  contact_non_autorise: 'Vous ne pouvez pas écrire à cette personne.',
  trop_de_demandes: 'Trop de demandes en attente. Patientez le temps qu’elles soient traitées.',
  code_inconnu: 'Ce code élève est inconnu. Vérifiez-le auprès de l’élève.',
  quiz_indisponible: 'Ce quiz n’est pas disponible pour vous.',
  quiz_vide: 'Ce quiz n’a pas encore de questions.',
  logo_invalide: 'Ce logo n’est pas valide.',
  pas_un_eleve: 'Cette personne n’est pas inscrite comme élève dans cet établissement.',
  pas_un_professeur: 'Cette personne n’est pas inscrite comme professeur dans cet établissement.',
  lien_invalide: 'Ce lien parent-enfant n’est pas possible.',
  eleve_hors_classe: 'Cet élève ne fait pas partie de cette classe.',
  note_hors_bareme: 'La note doit être comprise entre 0 et le total du devoir.',
  fichier_invalide: 'Ce fichier n’est pas valide.',
  copie_deja_corrigee: 'Ce travail est déjà corrigé : il ne peut plus être modifié.',
};

export function isNetworkError(e) {
  const m = String(e?.message || e || '').toLowerCase();
  return !navigator.onLine || e?.name === 'TypeError' || /failed to fetch|networkerror|load failed|network request failed|fetch failed|timeout|abort/.test(m) || e?.status === 0;
}

export function friendly(e, fallback = 'Une erreur est survenue. Réessayez dans un instant.') {
  if (!e) return fallback;
  const raw = String(e.message || e.error_description || e.msg || e || '');
  const hit = Object.keys(CODES).find((k) => raw.includes(k));
  if (hit) return CODES[hit];
  const code = e.code || e.status;
  if (isNetworkError(e)) return 'Pas de connexion pour le moment. Vos données sont conservées, réessayez quand le réseau revient.';
  if (/Invalid login credentials/i.test(raw)) return 'Adresse e-mail ou mot de passe incorrect.';
  if (/Email not confirmed/i.test(raw)) return 'Confirmez d’abord votre adresse e-mail grâce au lien reçu dans votre messagerie.';
  if (/email_invalide/.test(raw)) return 'Cette adresse e-mail n’est pas valide.';
  if (/mot_de_passe_invalide/.test(raw)) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (/nom_invalide/.test(raw)) return 'Saisissez votre nom complet.';
  if (/creation_impossible/.test(raw)) return 'Le compte n’a pas pu être créé. Réessayez dans un instant.';
  if (/already registered|already been registered|user_already_exists/i.test(raw)) return 'Un compte existe déjà avec cette adresse. Connectez-vous.';
  if (/password.*(short|least|weak)|weak_password/i.test(raw)) return 'Mot de passe trop faible : utilisez au moins 8 caractères.';
  if (/rate limit|too many|over_email_send_rate_limit|429/i.test(raw) || code === 429) return 'Trop d’essais en peu de temps. Patientez une minute puis réessayez.';
  if (/email_address_not_authorized|error sending|sending (confirmation|recovery)/i.test(raw)) return 'L’e-mail n’a pas pu être envoyé. Contactez l’administrateur de la plateforme.';
  if (/invalid.*email|email.*invalid/i.test(raw)) return 'Cette adresse e-mail n’est pas valide.';
  if (/JWT|expired|refresh_token|not authenticated/i.test(raw)) return 'Votre session a expiré. Reconnectez-vous.';
  if (code === '42501' || /row-level security|permission denied|not allowed/i.test(raw)) return 'Vous n’avez pas l’autorisation de faire cela.';
  if (code === '23505' || /duplicate key/i.test(raw)) return 'Cet élément existe déjà.';
  if (code === '23503' || /foreign key/i.test(raw)) return 'Cette action n’est pas possible : d’autres éléments en dépendent.';
  if (code === '23514' || /check constraint/i.test(raw)) return 'Une des valeurs saisies n’est pas acceptée. Vérifiez le formulaire.';
  if (/payload too large|too large|exceeded the maximum/i.test(raw)) return 'Ce fichier est trop volumineux (25 Mo au maximum).';
  if (/mime type|not supported|invalid_mime/i.test(raw)) return 'Ce type de fichier n’est pas accepté.';
  return fallback;
}
