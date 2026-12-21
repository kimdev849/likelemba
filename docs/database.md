# Base de données

PostgreSQL en production (`DATABASE_URL`), PGlite en développement et tests.
Migrations SQL versionnées dans `backend/migrations/` :

- `001_initial.sql` — schéma complet, index et contraintes.
- `002_rls.sql` — Row Level Security (activation des politiques).

## Principes

- Identifiants `uuid` (`gen_random_uuid()`).
- Montants : `integer` en FCFA (`currency = 'XAF'`).
- Dates d'échéance : `date` ; horodatages : `timestamptz`.
- Suppression logique / historique : les cycles terminés et les groupes ne sont pas supprimés.
- Contraintes d'unicité métier : une tête par numéro et par cycle, un tour par numéro et par
  cycle, une période par numéro et par cycle, un paiement par `idempotency_key`, un webhook par
  `(provider, event_id)`, une notification par `dedupe_key`.

## Tables principales

| Table | Contenu |
| --- | --- |
| `users` | Comptes (téléphone E.164 unique, nom, rôle `MEMBER`/`ADMIN`, statut) |
| `otp_codes` | Codes OTP hachés (AUTH, PHONE_CHANGE, PAYMENT_METHOD), tentatives, expiration |
| `sessions` | Refresh tokens (hash, révocation, appareil, IP) |
| `notification_preferences` | Préférences par type d'alerte |
| `payment_methods` | Numéros Mobile Money par utilisateur, opérateur, vérification, défaut |
| `groups` | Groupes (nom, description, responsable, statut) |
| `group_members` | Adhésions (rôle OWNER/MEMBER, statut ACTIVE/LEFT/REMOVED) |
| `invitations` | Invitations (code, expiration, usages max, statut) |
| `cycles` | Cycles d'un groupe (numéro, montant/tête, fréquence, dates, règle de retard, statut, total têtes) |
| `heads` | Têtes d'un membre pour un cycle (numéro, statut) |
| `turns` | Tours d'un cycle : un par tête, bénéficiaire, date prévue, statut |
| `cycle_participants` | Confirmation de participation des membres à un cycle |
| `contribution_periods` | Échéances d'un cycle (numéro, date, statut) |
| `contributions` | Cotisations : une par tête et par période (montant attendu/confirmé, statut, échéance) |
| `payments` | Paiements Mobile Money (référence interne, montants, frais, statut, idempotence) |
| `payment_items` | Cotisations couvertes par un paiement (paiement multi-têtes) |
| `payouts` | Versements de cagnotte par tour (bénéficiaire, montant net, statut) |
| `payment_fees` | Frais par paiement ou versement (opérateur / plateforme) |
| `webhook_events` | Événements webhook reçus (idempotence, résultat, traitement) |
| `announcements` | Annonces du responsable |
| `group_events` | Historique lisible des événements du groupe |
| `notifications` | Notifications in-app (type, titre, message, données, lecture, déduplication) |
| `push_devices` | Jetons push Expo des appareils |
| `complaints` / `complaint_events` | Réclamations et suivi |
| `audit_logs` | Trace des actions sensibles (acteur, action, entité, ancienne/nouvelle valeur) |

## Relations clés

```
groups 1─n group_members 1─n heads n─1 cycles
cycles 1─n turns (1 par tête)
cycles 1─n contribution_periods 1─n contributions n─1 heads
payments 1─n payment_items n─1 contributions
turns 1─0..1 payouts
```

- Une période N correspond au tour N (`contribution_periods.period_number = turns.turn_number`).
- Total des tours = total des têtes du cycle (`cycles.total_heads`).
- Un paiement couvre une ou plusieurs cotisations du même groupe ; chaque tête a sa ligne.

## Statuts

- Groupe : `DRAFT`, `PENDING`, `READY`, `ACTIVE`, `SUSPENDED`, `COMPLETED`, `ARCHIVED`.
- Cycle : `DRAFT`, `PENDING_VALIDATION`, `READY`, `ACTIVE`, `COMPLETED`, `CANCELLED`.
- Tour : `UPCOMING`, `IN_PROGRESS`, `CONTRIBUTIONS_COMPLETE`, `PAYOUT_PENDING`, `PAID`, `CANCELLED`.
- Cotisation : `TO_PAY`, `PENDING`, `PARTIALLY_PAID`, `PAID`, `LATE`, `FAILED`, `CANCELLED`.
- Paiement : `CREATED`, `INITIATED`, `PENDING`, `SUCCEEDED`, `FAILED`, `EXPIRED`, `REVERSED`,
  `REFUND_PENDING`, `REFUNDED`.
- Versement : `CREATED`, `INITIATED`, `PENDING`, `VERIFICATION_REQUIRED`, `SUCCEEDED`, `FAILED`, `EXPIRED`.

## Migrations

```bash
cd backend
npm run migrate        # applique les fichiers SQL non encore appliqués
```

Le serveur applique aussi les migrations au démarrage (`server.ts`). Les migrations sont
enregistrées dans `schema_migrations`.
