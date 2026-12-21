# LIKELEMBA+

Application de gestion des cotisations rotatives traditionnelles (likilimba / tontine) :
chaque membre cotise selon le nombre de **têtes** qu'il possède, et chaque tête reçoit la
**cagnotte** à son tour. LIKELEMBA+ gère les groupes, les cycles, les cotisations Mobile Money
(sandbox pour le MVP), les versements, les notifications et le support.

## Structure du projet

```
.
├── mobile/      Application React Native + Expo (TypeScript, Expo Router)
├── backend/     API REST Express + TypeScript + PostgreSQL (ou PGlite en dev/test)
├── admin/       Back-office web React + Vite (comptes ADMIN uniquement)
├── docs/        Documentation (architecture, base, API, règles métier, installation)
├── package.json Scripts racine (typecheck, tests, build, dev)
└── .gitignore
```

## Démarrage rapide

Prérequis : Node.js ≥ 20 et npm. Aucune base externe n'est nécessaire en développement
(PGlite est utilisé automatiquement si `DATABASE_URL` est absent).

```bash
# 1. Installer les dépendances
npm run install:all

# 2. Configurer le backend
cp backend/.env.example backend/.env

# 3. Lancer l'API (http://localhost:3000)
npm run backend:dev

# 4. Lancer l'application mobile (nouveau terminal)
cp mobile/.env.example mobile/.env
npm run mobile:start

# 5. Lancer le back-office admin (nouveau terminal) — http://127.0.0.1:5173
npm run backend:grant-admin -- +242061234567   # promouvoir un compte existant
npm run admin:dev
```

En développement, le code OTP est renvoyé dans la réponse (`devCode`) et affiché dans l'app
(voir `docs/setup.md`). Les paiements utilisent le prestataire **sandbox** : aucun argent réel
n'est débité.

## Vérifications

```bash
npm run typecheck      # backend + mobile + admin
npm run test           # tests backend (Vitest + PGlite) + tests mobile
npm run backend:build  # build de l'API (tsup → backend/dist)
npm run admin:build    # build du back-office (admin/dist)
```

## Documentation

- [docs/architecture.md](docs/architecture.md) — architecture, dossiers, modules, sécurité
- [docs/database.md](docs/database.md) — modèle de données et migrations
- [docs/api.md](docs/api.md) — endpoints REST `/api/v1`
- [docs/business-rules.md](docs/business-rules.md) — règles métier appliquées
- [docs/setup.md](docs/setup.md) — installation, variables d'environnement, tests

## État du MVP

- Mobile : parcours complet (connexion OTP, groupes, conditions, têtes/ordre, validation du
  cycle, paiements Mobile Money sandbox, cagnottes, notifications, réclamations, paramètres).
- Back-office admin : application web réelle branchée sur l'API (`/api/v1/admin`), réservée aux
  comptes `ADMIN` : vue d'ensemble, utilisateurs, groupes, paiements, versements, webhooks,
  réclamations, journal d'audit (voir `admin/README.md`).
- Backend : API complète, permissions centralisées, journalisation et audit.
- Non inclus dans ce MVP : prestataires réels MTN MoMo / Airtel Money (nécessitent les contrats
  API), envoi réel de SMS (fournisseur console).
