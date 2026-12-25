# admin/ — Back-office web LIKELEMBA+

Back-office web de LIKELEMBA+ (React + Vite + TypeScript). Il consomme l'API réelle du backend
(`/api/v1/admin/*`) et n'affiche aucune donnée factice. Seuls les comptes `role = 'ADMIN'` et
`status = 'ACTIVE'` peuvent se connecter.

## Démarrage

```bash
# 1. Installer les dépendances (si ce n'est pas déjà fait : npm run install:all à la racine)
npm install

# 2. Lancer le backend (dans un autre terminal, à la racine)
npm run backend:dev

# 3. Promouvoir un compte administrateur (le compte doit exister : connexion OTP dans le mobile ou dans l'admin)
#    Avec PGlite (sans DATABASE_URL), arrêter le backend avant, puis le redémarrer après.
npm run backend:grant-admin -- +242061234567

# 4. Lancer le back-office : http://127.0.0.1:5173
npm run dev
```

En développement, Vite redirige `/api` vers `http://localhost:3000`
(modifiable avec `VITE_API_PROXY_TARGET` dans `admin/.env`).
Pour un build de production, définir `VITE_API_URL` (ex. `https://api.example.com/api/v1`).

## Connexion

1. Choisir « Mot de passe » (numéro + mot de passe) ou « Code SMS » (numéro + code OTP à 6 chiffres).
2. Saisir le code OTP à 6 chiffres reçu (en développement, le code est affiché dans l'écran si
   `OTP_DEV_RETURN_CODE=true` côté backend).
3. Si le compte n'a pas le rôle `ADMIN`, l'accès est refusé et la session est fermée.
4. La session est conservée dans `localStorage` ; le jeton d'accès est renouvelé automatiquement
   (refresh token) et vérifié au chargement (`/auth/me`).

## Écrans

| Écran | Route | Contenu |
| --- | --- | --- |
| Vue d'ensemble | `/` | Compteurs réels (utilisateurs, groupes, cycles, paiements, versements, réclamations, webhooks) et derniers éléments |
| Statistiques | `/stats` | Indicateurs réels sur 7, 30 ou 90 jours : collecté, versé, solde, commission, taux de réussite, membres payants, séries par jour, répartitions par opérateur/statut/catégorie, meilleurs groupes, export CSV, actualisation automatique |
| Utilisateurs | `/users`, `/users/:id` | Recherche, filtres, détail (groupes, moyens de paiement masqués, paiements, versements, notifications), suspension/réactivation, changement de rôle |
| Groupes | `/groups`, `/groups/:id` | Membres, cycles, tours, têtes et événements du dernier cycle |
| Paiements | `/payments`, `/payments/:id` | Détail, cotisations réglées, reçu, audit, vérification auprès du prestataire |
| Versements | `/payouts`, `/payouts/:id` | Détail, bénéficiaire, reçu, audit, vérification auprès du prestataire |
| Webhooks | `/webhooks` | Événements reçus des prestataires, résultat de traitement, charge utile |
| Réclamations | `/complaints`, `/complaints/:id` | Traitement : statut (`NEW`, `IN_PROGRESS`, `WAITING_INFO`, `RESOLVED`, `REJECTED`), note, résolution obligatoire pour clôturer/rejeter, historique |
| Journal d'audit | `/audit` | Actions sensibles : acteur, action, objet, avant/après, motif |

Règles de sécurité appliquées côté backend (et reflétées dans l'interface) :

- un administrateur ne peut pas modifier son propre statut ni son propre rôle ;
- le dernier administrateur actif ne peut pas être suspendu ni rétrogradé ;
- la suspension révoque toutes les sessions du compte et bloque toute connexion ;
- chaque action d'administration est inscrite dans `audit_logs` ;
- les numéros de moyens de paiement sont masqués (`+2420****002`).

## Vérifications

```bash
npm run typecheck   # tsc --noEmit
npm run build       # tsc --noEmit + vite build → admin/dist
```

## Structure

```
admin/
├── index.html
├── public/               # logo.png et favicon.png repris de l'application mobile
├── vite.config.ts        # proxy /api → backend
├── src/
│   ├── main.tsx
│   ├── App.tsx           # routeur, session, layout
│   ├── api.ts            # fetch + refresh 401 + localStorage
│   ├── components.tsx    # composants partagés
│   ├── utils.ts          # formats FCFA/dates, libellés de statuts
│   ├── styles.css
│   └── pages/            # Login, Overview, Users, Groups, Payments, Operations, Complaints
└── .env.example
```
