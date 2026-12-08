# École Intelligente

Plateforme éducative multi-établissements (République démocratique du Congo), en PWA.
*Une école plus proche de vous, partout en RDC.*

Application en ligne : https://mnl-42.github.io/-cole-intelligente-/

## Fonctionnement

- **Inscription immédiate** : un nom, un e-mail, un mot de passe, et le compte est enregistré dans le cloud et connecté. Pas de confirmation par e-mail.
- **Élèves et parents** entrent tout de suite dans l'établissement choisi.
- **Professeurs** : la direction valide l'accès d'un clic (ou « Tout accepter »), car un professeur voit les membres de l'école.
- **Direction** : l'établissement est créé et actif dès l'inscription. La plateforme peut le suspendre.
- **Plusieurs administrateurs** : le fondateur (qui a créé l'école) ajoute des administrateurs par e-mail ou nomme un professeur administrateur, et peut leur retirer ce rôle (page Membres). Les autres administrateurs gèrent l'école mais ne nomment personne.
- **Messages** : chaque conversation et chaque notification indique qui écrit : Parent (de quel élève), Élève, Professeur ou Administration.
- **Photos de profil** : visibles par les membres de l'école autorisés à voir ce profil ; les fichiers restent privés (adresses temporaires signées).
- Classes, matières, élèves, devoirs, quiz, notes, annonces, messages, SOS et bibliothèque sont gérés par établissement. Hors connexion, les envois restent « en attente » jusqu'à confirmation du serveur.

## Pensé pour la RDC

- **Appel** : les professeurs notent les absents par classe et par date ; parents et élèves les voient dans « Résultats ».
- **Partage WhatsApp** : annonces et invitation de l'école (« Inviter » dans l'espace direction), via la feuille de partage du téléphone ou WhatsApp.
- **Relevé de notes imprimable** : bouton « Imprimer » dans les résultats (PDF ou papier).
- **Photos et drapeau** : photos libres de droits d'élèves africains en classe (Pexels) et drapeau de la RDC dessiné en SVG, en haut des pages principales et en bas de page. Option « Sans photos » dans Profil pour économiser les données.

## Affichage sur tous les écrans

- L'interface se met à l'échelle de l'écran : taille normale jusqu'à ~1200 px de côté, puis proportionnelle au plus petit côté (télévision, 4K, mur d'images carré ou panoramique).
- Tout est en `rem`; l'agencement (menu en bas, menu étroit, menu complet, colonnes) dépend de la place réelle, via des classes posées par `js/display.js`.
- **Plein écran** : bouton dans la barre du haut, bouton flottant sur les écrans de connexion, ou touche **F**. **Mode présentation** (plein écran sans menus) et **taille réglable** (85 % à 300 %, mémorisée) dans le panneau « Affichage ».

## Style visuel

- **Verre dépoli (glassmorphism)** : cartes, barres, fenêtres et messages translucides, reflet lumineux en haut, bord clair, légère lueur sur les boutons principaux, l'onglet actif et les icônes. Les couleurs et les réglages sont des variables (`css/variables.css`, thème clair dans `css/themes.css`), les règles du verre sont dans `css/glass.css`.
- **Palette** : nuit `#06111F`, émeraude `#10B981`, turquoise `#00D6B5`, or `#D4AF37`, blanc `#F5F7FA`, gris `#94A3B8`, plus des accents d'illustration (ciel, violet, rose, ambre) pour les icônes. Fond en « aurore » très douce.
- **Performance et accessibilité** : le flou d'arrière-plan n'est actif qu'à partir de la tablette et jamais en mode « Sans photos » ; il est aussi coupé si l'appareil demande moins de transparence. Plus de contraste sur grand écran et vidéoprojecteur.

## Contenu du dépôt

| Dossier | Rôle |
|---|---|
| `supabase/migrations/` | Base de données (0001 à 0007) : tables, règles de sécurité par école (RLS), actions automatiques, stockage, temps réel, inscription immédiate, administrateurs multiples, rôle dans les messages, index et règles RLS optimisés. À appliquer dans l'ordre. |
| `supabase/functions/inscription/` | Fonction serveur qui crée le compte (clé de service uniquement côté Supabase, jamais dans le navigateur). |
| `supabase/tests/securite.sql` | Test d'étanchéité entre écoles et entre rôles. Il se termine volontairement par une erreur `RESULTATS`, qui annule les données d'essai. |
| `index.html`, `manifest.json`, `config.js`, `sw.js` | Point d'entrée de la PWA. `config.js` ne contient que la clé publique Supabase. |
| `css/`, `js/`, `assets/`, `vendor/` | Interface, scripts, icônes, polices et bibliothèques (sans étape de compilation). |
| `tools/gen-sw.py` | Régénère la liste des fichiers de `sw.js` : `python3 tools/gen-sw.py` après tout ajout de fichier. |

## Sécurité

- Aucune clé secrète dans ce dépôt : seule la clé publique (« publishable ») de Supabase est utilisée dans le navigateur.
- La protection des données repose sur les règles RLS de la base, jamais sur le JavaScript de l'interface.
- Une école n'accède pas aux données d'une autre ; un parent ne voit que ses enfants ; l'espace plateforme est réservé aux administrateurs de la plateforme.

## À savoir

- Compte « super administrateur » : à ajouter dans la table `platform_admins` (une ligne par e-mail/compte).
- Pour les e-mails de réinitialisation de mot de passe : dans Supabase > Authentication > URL, mettre l'adresse de l'application ci-dessus.
