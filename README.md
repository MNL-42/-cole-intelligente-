# École Intelligente

Plateforme éducative multi-établissements (République démocratique du Congo), en PWA.

> **Chantier en cours.** L'interface de l'application n'est pas encore dans ce dépôt : ne pas activer la publication (GitHub Pages) pour le moment.

## Contenu actuel

| Dossier | Rôle |
|---|---|
| `supabase/migrations/` | Base de données : tables, règles de sécurité par école (RLS), actions automatiques, stockage et temps réel. À appliquer dans l'ordre des numéros. |
| `supabase/tests/securite.sql` | Test d'étanchéité entre écoles et entre rôles. Il se termine volontairement par une erreur `RESULTATS`, qui annule toutes les données d'essai. |
