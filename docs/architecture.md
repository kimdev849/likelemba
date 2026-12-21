# Architecture

## Vue d'ensemble

```
Application mobile (Expo / React Native)
        │  HTTPS + JWT (Bearer)
        ▼
API REST /api/v1 (Express + TypeScript + Zod)
        │
        ├── PostgreSQL (production, via DATABASE_URL / driver `pg`)
        └── PGlite (développement et tests, sans serveur)
        │
        ▼
Prestataire de paiement (interface PaymentProvider)
        ├── SandboxPaymentProvider (dev/test — signé HMAC, aucun argent réel)
        └── MTN MoMo / Airtel Money (à implémenter avec les contrats API)
```

Le mobile ne parle **qu'à l'API** : aucun secret, aucune clé de paiement et aucune requête
directe au prestataire ne sont présents dans l'application.

## Dossiers

| Dossier | Rôle |
| --- | --- |
| `backend/` | API REST, migrations SQL, tests |
| `mobile/` | Application Expo (routes dans `src/app/`, code dans `src/`) |
| `admin/` | Réservé au back-office web (phase 2) |
| `docs/` | Documentation |

## Backend

```
backend/
├── migrations/           001_initial.sql (schéma), 002_rls.sql (Row Level Security)
├── src/
│   ├── config/env.ts     Chargement + validation Zod de l'environnement
│   ├── context.ts        Dépendances injectées (db, env, paymentProvider)
│   ├── app.ts            Assemblage Express, CORS, Helmet, limiteur, routes
│   ├── server.ts         Démarrage HTTP, migrations, tâches planifiées
│   ├── database/         Abstraction Db (pg-driver, pglite-driver, migrate)
│   ├── shared/           Erreurs, logger JSON, schémas Zod, argent, téléphone, dates, événements
│   ├── middleware/       auth (JWT), validate (Zod), rate-limit, request-id, erreurs
│   ├── integrations/     payment-provider (sandbox + interface), push (Expo)
│   ├── modules/          auth, users, groups, invitations, heads, cycles, turns,
│   │                     contributions, payments, payouts, notifications, announcements,
│   │                     complaints, home, permissions
│   └── jobs/scheduler.ts Retards et rappels (tâche interne, toutes les 60 s)
└── tests/                Vitest + supertest + PGlite en mémoire
```

### Conventions backend

- Réponses : `{ "data": ... }` (+ `meta` pour les listes paginées).
- Erreurs : `{ "error": { "code", "message", "details?" } }` avec statut HTTP adapté.
- Validation : Zod sur `body`, `params`, `query` (middleware `validate`).
- Permissions centralisées dans `modules/permissions.ts` (`requireGroupMember`,
  `requireGroupOwner`) — jamais confiance à l'UI.
- Montants : entiers en FCFA (`XAF`), aucune décimale.
- Journalisation : JSON structuré (`logger`), identifiant de requête `x-request-id`.
- Audit : `audit_logs` pour les actions sensibles (création, conditions, validation, démarrage,
  paiements, versements, transfert de responsable, changement de numéro, réclamations).
- Idempotence : `webhook_events` (clé `provider + event_id`), `idempotency_key` optionnelle sur
  l'initiation de paiement, statuts terminaux jamais modifiés.
- Rate limiting : limiteur global API + limiteurs renforcés OTP et paiements (désactivé en test).

### Base de données

- Driver `pg` si `DATABASE_URL` est défini (ou en production), sinon PGlite (dev/test).
- PGlite sérialise les requêtes par mutex (une seule connexion) ; les instructions SQL
  multi-commandes des migrations sont exécutées via `exec`.
- Migrations versionnées dans `backend/migrations/`, appliquées au démarrage du serveur et par
  `npm run migrate`.
- `002_rls.sql` active la Row Level Security (défense en profondeur ; l'API utilise le rôle
  propriétaire, les droits applicatifs sont contrôlés par les permissions centralisées).

### Paiements

- `PaymentProvider` : `initiateCollection`, `initiatePayout`, `getTransactionStatus`,
  `verifyWebhook`, `quoteCollectionFee`, `quotePayoutFee`.
- `SandboxPaymentProvider` : renvoie `PENDING` à l'initiation ; le résultat arrive par webhook
  signé `x-provider-signature = HMAC-SHA256(secret, corps brut)` sur
  `POST /api/v1/payments/webhooks/sandbox`. Refusé en production.
- La factory refuse `mtn`, `airtel`, `mtn_momo`, `airtel_money` avec un message explicite tant
  que les contrats API ne sont pas disponibles. Aucun faux prestataire réel n'est simulé.
- Un paiement ou versement n'est jamais marqué réussi sur la seule réponse d'initiation :
  il faut un webhook signé ou une vérification de statut auprès du prestataire.

## Mobile

```
mobile/src/
├── app/            Routes Expo Router
│   ├── (auth)/     phone, verify, profile-setup
│   ├── (tabs)/     home, groups, payments, profile
│   ├── groups/     new, [id]/index, conditions, heads, invite, announcements, members, history
│   ├── cycles/     [cycleId]/turns
│   ├── payments/   checkout, [id]
│   ├── payouts/    [id]
│   ├── settings/   edit-profile, notifications, payment-methods, phone, privacy
│   ├── support/    index, new
│   ├── invite/     [code]
│   └── notifications.tsx
├── components/     ui.tsx (Card, Button, TextField, Badge, états…), layout.tsx (Screen, Header)
├── config/         env.ts (EXPO_PUBLIC_API_URL)
├── services/       http.ts (fetch + refresh 401), api.ts, queries.ts (TanStack Query), push.ts, token-storage.ts
├── store/          auth.ts (Zustand + SecureStore)
├── theme/          tokens (couleurs, espacements, typographie)
├── types/          types API
└── utils/          format, phone, status (+ tests Vitest)
```

- Jeton d'accès et jeton de rafraîchissement stockés dans **expo-secure-store** (localStorage
  en preview web uniquement).
- Renouvellement automatique sur 401 (une seule requête de refresh à la fois).
- TanStack Query gère le cache, les états chargement / erreur / vide et le rechargement.
- Les montants affichés utilisent `formatFcfa` (français, FCFA).
- Un paiement en attente est affiché « En attente de confirmation » et jamais comme réussi.
- Formulaires : React Hook Form + Zod sont disponibles pour les formulaires complexes ;
  les écrans validés ici utilisent des contrôles explicites avec messages français.

## Sécurité

- Helmet, CORS configurable (`CORS_ORIGINS`), limite de taille JSON (1 Mo).
- JWT d'accès courts (15 min par défaut), refresh tokens rotatifs et révocables (sessions).
- OTP hachés (HMAC-SHA256), expiration, nombre maximal de tentatives, anti-rejeu.
- En production, `env.ts` refuse : sandbox, secrets faibles (< 32 caractères), secrets par
  défaut, `OTP_DEV_RETURN_CODE=true`, commission activée sans taux.
- Webhooks : vérification de signature à temps constant, idempotence par `event_id`.
- Numéros masqués dans les réponses (`+2420****567`).

## Limites connues du MVP

- SMS réels non envoyés (fournisseur `console` ; code retourné en dev uniquement).
- Prestataires MTN MoMo / Airtel Money réels non implémentés (contrats API requis).
- Push Expo optionnelles : en cas d'échec/absence de configuration, les notifications in-app
  restent disponibles.
- Back-office admin web non développé (phase 2).
- Le scheduler interne tourne dans le processus API (suffisant pour un MVP, à externaliser
  pour la montée en charge).
