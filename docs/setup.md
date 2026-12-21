# Installation et configuration

## Prérequis

- Node.js ≥ 20 (testé avec Node 26) et npm.
- Aucun PostgreSQL ni Docker n'est requis en développement : PGlite (PostgreSQL WASM embarqué)
  est utilisé automatiquement quand `DATABASE_URL` est absent.

## Installation

```bash
npm run install:all
```

(ou `npm --prefix backend install && npm --prefix mobile install && npm --prefix admin install`).

## Backend

```bash
cp backend/.env.example backend/.env
npm run backend:dev       # tsx watch — http://localhost:3000
```

Au démarrage, les migrations SQL de `backend/migrations/` sont appliquées automatiquement.
En développement avec PGlite sans `PGLITE_DATA_DIR`, la base est en mémoire (réinitialisée à
chaque redémarrage). Pour conserver les données en local, définir par exemple
`PGLITE_DATA_DIR=./.pglite`.

### Variables d'environnement principales

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, `production` |
| `PORT` | `3000` | Port HTTP |
| `DATABASE_URL` | — | URL PostgreSQL (prod / base managée). Si absent : PGlite en dev |
| `DB_DRIVER` | auto | `pg` ou `pglite` (forçage) |
| `PGLITE_DATA_DIR` | mémoire | Dossier de persistance PGlite en dev |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | dev par défaut | Secrets JWT (≥ 32 caractères en production) |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Durée du jeton d'accès |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Durée du refresh token |
| `OTP_SECRET` | dev par défaut | Secret de hachage des OTP (≥ 32 caractères en production) |
| `OTP_TTL_SECONDS` | `300` | Validité d'un code |
| `OTP_MAX_ATTEMPTS` | `5` | Tentatives max par code |
| `OTP_DEV_RETURN_CODE` | `true` (dev) | Renvoie `devCode` dans les réponses hors production |
| `SMS_PROVIDER` | `console` | Fournisseur SMS (console pour le MVP) |
| `PAYMENT_MODE` | `sandbox` | `sandbox` ou `live` |
| `PAYMENT_PROVIDER` | `sandbox` | `sandbox` uniquement pour le MVP (`mtn`/`airtel` refusés tant que non implémentés) |
| `PAYMENT_SANDBOX_WEBHOOK_SECRET` | `sandbox-webhook-secret-dev` | Secret HMAC des webhooks sandbox |
| `PROVIDER_FEE_FLAT` | `0` | Frais opérateur fixes (FCFA) |
| `PROVIDER_FEE_BPS` | `0` | Frais opérateur en points de base |
| `COMMISSION_ENABLED` | `false` | Active la commission LIKELEMBA+ |
| `COMMISSION_RATE_BPS` | `0` | Taux de commission en points de base (100 = 1 %) |
| `PUSH_NOTIFICATION_ENABLED` | `false` | Envoi push Expo |
| `APP_BASE_URL` | `http://localhost:8081` | Base des liens d'invitation |
| `API_BASE_URL` | `http://localhost:3000` | URL publique de l'API |
| `CORS_ORIGINS` | `*` | Origines autorisées (séparées par des virgules) |

En production, `loadEnv` refuse la sandbox, les secrets faibles ou par défaut,
`OTP_DEV_RETURN_CODE=true`, et une commission activée sans taux.

### Build et production

```bash
npm run backend:build     # tsup → backend/dist
npm run backend:start     # node dist/server.js
```

Avec une base PostgreSQL managée (Supabase, Neon, etc.) : renseigner `DATABASE_URL`
(et `PGSSLMODE=require` si nécessaire selon l'hébergeur), puis `npm run backend:migrate`.

### Tâches planifiées

Le scheduler interne exécute toutes les 60 s `runOverdueJob` (cotisations en retard) et
`runReminderJob` (rappels à 2 jours). Aucune file externe n'est requise pour le MVP.

## Mobile

```bash
cp mobile/.env.example mobile/.env
npm run mobile:start
```

- `EXPO_PUBLIC_API_URL` : URL de base de l'API (défaut `http://localhost:3000/api/v1`).
  Sur un appareil physique, utiliser l'adresse IP locale de la machine (ex.
  `http://192.168.1.20:3000/api/v1`), pas `localhost`.
- L'application s'ouvre dans Expo Go / un build de développement / le navigateur (preview web).
- En développement, le code OTP est renvoyé par l'API et affiché dans l'écran de vérification
  (« Mode développement : code de test … »).

### Vérifications mobile

```bash
npm run mobile:typecheck
npm run mobile:test
```

## Back-office admin

```bash
npm run backend:grant-admin -- +242061234567   # promouvoir un compte existant (--revoke pour retirer)
npm run admin:dev                             # http://127.0.0.1:5173
```

- Le compte doit exister : se connecter une première fois (mobile ou écran de connexion admin)
  puis lancer `grant-admin`. La commande utilise `backend/.env` (même base que le backend).
- Avec PGlite (sans `DATABASE_URL`), un seul processus peut ouvrir le dossier de données :
  arrêter le backend, lancer `grant-admin`, puis redémarrer le backend. Avec PostgreSQL
  (`DATABASE_URL`), `grant-admin` peut tourner pendant que le backend tourne.
- `admin/.env` (optionnel) : `VITE_API_PROXY_TARGET` (défaut `http://localhost:3000`) en dev,
  `VITE_API_URL` (URL complète de l'API) pour un build de production.
- `npm run admin:build` produit `admin/dist`.
- Détails des écrans et des règles : `admin/README.md`.

## Tests backend

```bash
npm run backend:test
```

- Vitest + supertest, base PGlite en mémoire recréée par test, exécution séquentielle
  (`singleFork`).
- Fichiers : `auth`, `groups`, `cycles`, `payments`, `security`, `jobs`, `business`, `admin`.
- Le limiteur de débit est désactivé en `NODE_ENV=test`.

## Vérifications globales

```bash
npm run typecheck
npm run test
npm run backend:build
npm run admin:build
```

## Dépannage

- **Port 3000 occupé** : changer `PORT` dans `backend/.env`.
- **Erreur réseau dans le mobile** : vérifier `EXPO_PUBLIC_API_URL` et que l'API tourne ;
  redémarrer Expo après modification du `.env`.
- **Paiement bloqué en attente** : normal en sandbox tant qu'aucun webhook signé n'a confirmé.
  Envoyer un webhook `SUCCESS` (voir `docs/api.md`) ou appuyer sur « Vérifier le statut »
  (le prestataire sandbox mémorise le dernier résultat reçu).
- **Réinitialiser les données locales** : supprimer `PGLITE_DATA_DIR` (ou sa valeur dans `.env`).
