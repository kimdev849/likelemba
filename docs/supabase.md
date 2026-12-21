# Intégration de Supabase — LIKELEMBA+

## Objectifs

- Connecter le **backend** à Supabase PostgreSQL.
- Préparer un **client Supabase** côté mobile (optionnel, non câblé aux flux existants).
- Conserver toutes les fonctionnalités actuelles sans casser l'architecture.

## 1. Backend — Connexion à Supabase PostgreSQL

### 1.1 Modifier `backend/.env`

Ajouter la chaîne de connexion PostgreSQL fournie par Supabase :

```
DATABASE_URL=postgres://postgres:<MOT_de_passe>@db.kpgvqfparmfdeewbdyai.supabase.co:5432/postgres?sslmode=require
DB_DRIVER=pg
```

- Remplacer `<MOT_de_passe>` par le mot de passe de la base Supabase (disponible dans le tableau de bord Supabase).
- Laisser `PGLITE_DATA_DIR` vide (non nécessaire avec `DB_DRIVER=pg`).
- En production, `DB_DRIVER` devient `pg` automatiquement si `DATABASE_URL` est présent.

### 1.2 Migrations SQL

Toutes les migrations existantes dans `backend/src/migrations/` doivent être appliquées sur le schéma Supabase.

```bash
# Exemple (à adapter selon l'outil utilisé)
npx supabase db push
# ou via la CLI Supabase :
supabase db reset --import-from=backend/src/migrations
```

**Important** : Avant d'appliquer les migrations, vérifier que le schéma actuel (tables, RLS, contraintes) est compatible. Voir la section 2.

### 1.3 Sécurité — RLS (Row Level Security)

Après avoir appliqué les migrations, activer et configurer les politiques RLS sur chaque table concernée :

- `profiles` — seuls les utilisateurs authentifiés peuvent lire/insérer leur propre profil.
- `groups` — les membres peuvent lire leur groupe ; le propriétaire peut tout modifier.
- `heads`, `turns`, `contributions`, `payments`, `payouts`, `complaints`, etc. — règles adaptées aux rôles MEMBER / GROUP_OWNER / ADMIN.

**Ne jamais laisser de tables sans RLS en production.**

### 1.4 Redémarrer le backend

```
cd backend
npm run dev   # ou tsx watch
```

Le backend lira maintenant `DATABASE_URL` et se connectera au Postgres Supabase à la place de PGlite.

## 2. Mobile — Client Supabase (optionnel)

Le client Supabase côté mobile est créé mais **non intégré** aux appels API existants. Il peut être utilisé pour :

- Authentification supplémentaire (OAuth, magic link).
- Stockage de fichiers (images, documents).
- Sync en temps réel (realtime) si besoin.

### 2.1 Variables d'environnement

Dans `mobile/.env` (ou `mobile/.env.example`) :

```
EXPO_PUBLIC_SUPABASE_URL=https://kpgvqfparmfdeewbdyai.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_1s8sLycjG46cDaQv_JKDCQ_h7dKw9xG
```

### 2.2 Utilisation

Le fichier `mobile/src/services/supabase.ts` exporte `supabase` (null si les env sont manquantes). Exemple :

```ts
import { supabase } from '@/services/supabase';

// Télécharger une image
await supabase.storage
  .from('avatars')
  .upload(`user-${userId}.jpg`, file, { cacheControl: 'max-age=3600' });
```

### 2.3 Points critiques

- **Ne jamais utiliser la clé `service_role` dans le code mobile** : la clé fournie est `publishable`, destinée au client public.
- L'application mobile fonctionne pleinement **sans** ce client (tout passe par le backend API).
- Si le client est utilisé, les opérations de lecture/écriture doivent être sécurisées via les politiques RLS Supabase et ne doivent pas reproduire la logique métier du backend.

## 3. Stockage (Storage)

Si l'application a besoin de stocker des images ou documents :

1. Dans le tableau de bord Supabase, créer un bucket `avatars` (ou `documents`).
2. Configurer la politique publique ou authentifiée selon les besoins.
3. Utiliser le client `supabase.storage.from('avatars')` côté mobile ou depuis les fonctions backend.

## 4. Vérification finale

- Lancer le backend : il doit se connecter à Supabase sans erreur.
- Lancer l'application mobile : l'écran d'accueil et les flux doivent fonctionner (données venant du backend).
- Vérifier que les politiques RLS empêchent l'accès non autorisé entre groupes.
- Si le client Supabase mobile est inclus, tester qu'il ne casse aucune fonctionnalité existante.

## 5. Rollback (si nécessaire)

- Retirer la ligne `DATABASE_URL` du `backend/.env` et rétablir `DB_DRIVER=pglite` pour revenir au mode développement local.
- Supprimer les variables `EXPO_PUBLIC_SUPABASE_*` du mobile si le client n'est plus souhaité.

## 6. Déploiement du backend sur Render

Render n'a pas de connectivité IPv6 sortante. La connexion directe Supabase
(`db.<ref>.supabase.co:5432`) est IPv6 uniquement : elle échoue depuis Render.

### 6.1 Utiliser le pooler partagé Supabase (IPv4)

Dans le tableau de bord Supabase → Database → Connection pooling, activer le
pooler (Supavisor) puis copier la chaîne de connexion :

- Session mode (port 5432) : conserve l'état de session et les requêtes préparées.
  Recommandé pour un serveur long-running.
- Transaction mode (port 6543) : pour du trafic court/bursty. Désactive les
  requêtes préparées (le backend utilise des requêtes non nommées, compatible).

Format (session mode) :
```
postgresql://postgres.<PROJECT_REF>:<MOT_DE_PASSE>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require
```

Le nom d'utilisateur est `postgres.<PROJECT_REF>` (pas `postgres`). Le mot de
passe est celui de la base Supabase (URL-encodé si nécessaire).

### 6.2 Variables d'environnement Render

Le fichier `render.yaml` à la racine du dépôt configure le service web. Renseigner
au minimum dans Render → Environment :

- `DATABASE_URL` : chaîne du pooler (ci-dessus).
- `DB_DRIVER=pg`
- `NODE_ENV=production`
- Les secrets générés (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_SECRET`,
  `PAYMENT_SANDBOX_WEBHOOK_SECRET`) sont générés par Render (`generateValue`).

Ne jamais mettre de clé `service_role` dans le mobile.

### 6.3 Vérification

- Health check : `GET /health` doit renvoyer `{ "status": "ok" }`.
- Au démarrage, les migrations sont appliquées automatiquement.
- Mettre à jour `API_BASE_URL` dans Render et `EXPO_PUBLIC_API_URL` côté mobile
  avec l'URL Render du backend.
