# École Intelligente

Plateforme éducative multi-établissements (République démocratique du Congo), en PWA.
*Une école plus proche de vous, partout en RDC.*

> **Chantier en cours : ne pas activer la publication (GitHub Pages) pour le moment.**
> La base de données est terminée et testée. L'application est écrite en partie et n'a pas encore été essayée dans un navigateur.

## État d'avancement

| Élément | État |
|---|---|
| Base de données Supabase (31 tables, règles RLS, actions automatiques, stockage privé, temps réel) | Terminée. Test de sécurité : 70 vérifications sur 70 réussies. |
| Socle de l'application (connexion, inscription, choix de l'école, navigation, thèmes, hors connexion, envois en attente) | Écrit, pas encore essayé dans un navigateur |
| Accueil élève, cours, leçons, éditeur de cours, bibliothèque (lecteur PDF, favoris, hors connexion), profil | Écrit, pas encore essayé |
| SOS et messagerie | Écrit, pas encore essayé |
| Devoirs, quiz, résultats, emploi du temps, annonces | **À écrire** |
| Espaces professeur, parent, administration de l'école, super administration | **À écrire** |
| `sw.js` (fonctionnement hors connexion de l'application) | **À écrire** |

Les pages marquées « à écrire » affichent un message d'erreur tant qu'elles n'existent pas.

## Contenu du dépôt

| Dossier | Rôle |
|---|---|
| `supabase/migrations/` | Base de données : tables, règles de sécurité par école (RLS), actions automatiques, stockage et temps réel. À appliquer dans l'ordre des numéros. |
| `supabase/tests/securite.sql` | Test d'étanchéité entre écoles et entre rôles. Il se termine volontairement par une erreur `RESULTATS`, qui annule toutes les données d'essai. |
| `index.html`, `manifest.json`, `config.js` | Point d'entrée de la PWA. `config.js` ne contient que la clé publique Supabase. |
| `css/`, `js/`, `assets/`, `vendor/` | Interface, scripts, icônes, polices et bibliothèques (sans étape de compilation). |

## Sécurité

- Aucune clé secrète n'est dans ce dépôt : seule la clé publique (« publishable ») de Supabase est utilisée dans le navigateur.
- La protection des données repose sur les règles RLS de la base, jamais sur le JavaScript de l'interface.
