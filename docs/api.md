# API REST — `/api/v1`

Toutes les réponses sont enveloppées : `{ "data": ... }` (+ `meta` pour les listes).
Les erreurs : `{ "error": { "code": "...", "message": "...", "details"?: ... } }`.
Authentification : `Authorization: Bearer <accessToken>` (sauf routes publiques indiquées).

## Santé et documents

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/health` | public | Statut du service (hors `/api/v1`) |
| GET | `/api/v1` | public | Nom et version de l'API |

## Authentification (`/auth`)

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| POST | `/auth/send-otp` | public | Envoie un code OTP (6 chiffres). En dev : `devCode` dans la réponse |
| POST | `/auth/verify-otp` | public | Vérifie le code, crée le compte si besoin, renvoie `accessToken`, `refreshToken`, `user`, `isNewUser`, `needsProfile` |
| POST | `/auth/refresh` | public | Renouvelle la session (rotation du refresh token) |
| POST | `/auth/logout` | public | Révoque le refresh token fourni |
| POST | `/auth/logout-all` | authentifié | Révoque toutes les sessions |
| GET | `/auth/me` | authentifié | Profil courant |

## Utilisateurs et paramètres (`/users/me`)

| Méthode | Route | Description |
| --- | --- | --- |
| GET | `/users/me` | Profil |
| PATCH | `/users/me` | Modifier `firstName`, `lastName`, `avatarUrl` |
| POST | `/users/me/phone/request` | Demander un changement de numéro (OTP sur le nouveau numéro) |
| POST | `/users/me/phone/confirm` | Confirmer le nouveau numéro avec le code |
| GET | `/users/me/notification-preferences` | Préférences de notifications |
| PATCH | `/users/me/notification-preferences` | Modifier les préférences |
| GET | `/users/me/payment-methods` | Liste des numéros Mobile Money |
| POST | `/users/me/payment-methods` | Ajouter un numéro (`operator`, `phone`) → code OTP à vérifier |
| POST | `/users/me/payment-methods/:methodId/verify` | Vérifier le numéro (`code`) |
| PATCH | `/users/me/payment-methods/:methodId` | Changer de numéro (re-vérification requise) / définir par défaut |
| DELETE | `/users/me/payment-methods/:methodId` | Supprimer (refusé si versement en cours) |

## Accueil

| Méthode | Route | Description |
| --- | --- | --- |
| GET | `/me/home` | Résumé : groupes actifs, prochaines cotisations, prochaine cagnotte, groupes récents, notifications non lues |

## Groupes (`/groups`)

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/groups?filter=active\|pending\|completed` | membre | Mes groupes |
| POST | `/groups` | authentifié | Créer un groupe (`name`, `description?`) → `DRAFT` |
| GET | `/groups/:groupId` | membre | Détail : groupe, cycle courant (prochaine cotisation, tour suivant, validation), cycles |
| PATCH | `/groups/:groupId` | responsable | Modifier nom/description et/ou conditions du cycle brouillon |
| GET | `/groups/:groupId/members` | membre | Membres, têtes, tours, participation |
| GET | `/groups/:groupId/history` | membre | Historique des événements |
| POST | `/groups/:groupId/join` | authentifié | Rejoindre avec un code et `headCount` |
| POST | `/groups/:groupId/leave` | membre | Quitter (refusé si cycle en cours, ou si responsable) |
| POST | `/groups/:groupId/transfer-ownership` | responsable | Transférer la responsabilité (`userId`) |
| GET | `/groups/:groupId/invitations` | responsable | Lister les invitations |
| POST | `/groups/:groupId/invitations` | responsable | Créer une invitation (`maxUses`, `expiresInHours`, `phone?`) |
| DELETE | `/groups/:groupId/invitations/:invitationId` | responsable | Révoquer |
| GET | `/groups/:groupId/heads?cycleId=` | membre | Têtes du cycle |
| POST | `/groups/:groupId/heads` | responsable | Ajouter des têtes (`groupMemberId?`, `count`) — cycle brouillon |
| GET | `/groups/:groupId/announcements` | membre | Annonces |
| POST | `/groups/:groupId/announcements` | responsable | Publier une annonce |
| GET | `/groups/:groupId/cycles` | membre | Cycles du groupe |
| POST | `/groups/:groupId/cycles` | responsable | Préparer un nouveau cycle (après `COMPLETED`) |

## Têtes, invitations, tours

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| PATCH | `/heads/:headId` | responsable | Activer/annuler une tête (cycle brouillon) |
| DELETE | `/heads/:headId` | responsable | Retirer une tête (cycle brouillon, sans cotisations) |
| GET | `/invitations/:code` | authentifié | Aperçu d'une invitation |
| POST | `/invitations/:code/accept` | authentifié | Accepter (`headCount`) |
| POST | `/invitations/:code/decline` | authentifié | Refuser |
| GET | `/turns/:turnId` | membre | Détail d'un tour (collecte, versement) |

## Cycles (`/cycles`)

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/cycles/:cycleId` | membre | Cycle, tours, périodes, participants |
| GET | `/cycles/:cycleId/turns` | membre | Tours du cycle |
| POST | `/cycles/:cycleId/turn-order` | responsable | Ordre `MANUAL` (`headIds`) ou `RANDOM` (brouillon) |
| POST | `/cycles/:cycleId/validate` | membre | Responsable : proposer ; membre : confirmer sa participation |
| POST | `/cycles/:cycleId/start` | responsable | Démarrer (`READY → ACTIVE`), générer périodes et cotisations |
| POST | `/cycles/:cycleId/complete` | responsable | Terminer le cycle (tous les tours `PAID`) |
| GET | `/cycles/:cycleId/contributions?periodNumber=&userId=&status=&page=&limit=` | membre | Cotisations du cycle |

## Cotisations

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/contributions/me?status=&groupId=&cycleId=&unpaidOnly=` | authentifié | Mes cotisations |
| GET | `/contributions/:contributionId` | propriétaire ou membre du groupe | Détail |
| POST | `/contributions/:contributionId/pay` | propriétaire | Payer une cotisation (raccourci de `/payments/initiate`) |

## Paiements (`/payments`)

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| POST | `/payments/quote` | authentifié | Devis : `contributionIds`, `operator` → `amount`, `providerFee`, `platformFee`, `totalDebited`, `headsCount`, `commissionEnabled` |
| POST | `/payments/initiate` | authentifié | Initier : `contributionIds`, `operator`, `phone?`, `methodId?`, `idempotencyKey?` → 201 `payment` `PENDING` ; 409 `PAYMENT_ALREADY_PENDING` |
| GET | `/payments?filter=all\|contributions\|payouts\|pending\|failed` | authentifié | Historique personnel (paiements + versements) |
| GET | `/payments/:paymentId` | propriétaire ou `ADMIN` | Détail + reçu |
| POST | `/payments/:paymentId/verify` | propriétaire ou `ADMIN` | Vérifier le statut auprès du prestataire |
| POST | `/payments/webhooks/:provider` | **signature prestataire** | Webhook (`x-provider-signature`) — idempotent |

Exemple de webhook sandbox :

```bash
BODY='{"eventId":"evt-1","reference":"PAY-XXXX","status":"SUCCESS"}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$PAYMENT_SANDBOX_WEBHOOK_SECRET" -hex | sed 's/^.* //')
curl -X POST http://localhost:3000/api/v1/payments/webhooks/sandbox \
  -H "Content-Type: application/json" -H "x-provider-signature: $SIG" -d "$BODY"
```

Statuts acceptés : `SUCCESS`, `SUCCEEDED`, `FAILED`, `EXPIRED`, `PENDING`.

## Versements (`/payouts`)

| Méthode | Route | Accès | Description |
| --- | --- | --- | --- |
| GET | `/payouts?page=&limit=` | authentifié | Mes versements (bénéficiaire) |
| GET | `/payouts/:payoutId` | bénéficiaire | Détail (+ reçu si `SUCCEEDED`) |
| POST | `/payouts/:payoutId/initiate` | bénéficiaire | Demander le versement (`paymentMethodId?`) — collecte complète requise |
| POST | `/payouts/:payoutId/verify` | bénéficiaire | Vérifier le statut auprès du prestataire |

## Notifications, annonces, réclamations

| Méthode | Route | Description |
| --- | --- | --- |
| GET | `/notifications?unreadOnly=true&page=&limit=` | Liste + `unreadCount` |
| PATCH | `/notifications/:notificationId/read` | Marquer comme lue |
| POST | `/notifications/read-all` | Tout marquer comme lu |
| POST | `/notifications/devices` | Enregistrer un jeton push Expo (`expoToken`, `platform?`) |
| GET | `/groups/:groupId/announcements` | Annonces (membre) |
| POST | `/groups/:groupId/announcements` | Publier (responsable) |
| GET | `/complaints` | Mes réclamations (`all=true` pour `ADMIN`) |
| POST | `/complaints` | Créer (`category`, `description`, `groupId?`, `paymentId?`, `payoutId?`) |
| GET | `/complaints/:complaintId` | Détail + événements (auteur ou `ADMIN`) |

## Administration (`/admin`) — rôle `ADMIN` requis

Toutes les routes exigent un jeton d'accès valide **et** `role = 'ADMIN'` (sinon 403
`ROLE_FORBIDDEN`). Les réponses suivent l'enveloppe `{ data, meta? }`.

| Méthode | Route | Description |
| --- | --- | --- |
| GET | `/admin/overview` | Compteurs réels (utilisateurs, groupes, cycles actifs, paiements, versements, réclamations, webhooks) + derniers éléments |
| GET | `/admin/users?search=&status=&role=&page=&limit=` | Liste paginée des comptes |
| GET | `/admin/users/:userId` | Détail : groupes, moyens de paiement masqués, paiements, versements, notifications |
| PATCH | `/admin/users/:userId` | `{ status?: 'ACTIVE'\|'SUSPENDED', role?: 'MEMBER'\|'ADMIN', reason? }` — auto-modification interdite (`SELF_MODIFICATION_FORBIDDEN`), dernier admin protégé (`LAST_ADMIN`), suspension = révocation des sessions, audit `ADMIN_USER_UPDATED` |
| GET | `/admin/groups?search=&status=&page=&limit=` | Liste paginée des groupes + dernier cycle |
| GET | `/admin/groups/:groupId` | Membres, cycles, tours/têtes du dernier cycle, événements |
| GET | `/admin/payments?status=&operator=&search=&page=&limit=` | Liste paginée des paiements |
| GET | `/admin/payments/:paymentId` | Détail + utilisateur + audit |
| POST | `/admin/payments/:paymentId/verify` | Vérification auprès du prestataire (admin, non propriétaire autorisé) ; audit `ADMIN_PAYMENT_VERIFIED` |
| GET | `/admin/payouts?status=&search=&page=&limit=` | Liste paginée des versements |
| GET | `/admin/payouts/:payoutId` | Détail + bénéficiaire + audit |
| POST | `/admin/payouts/:payoutId/verify` | Vérification auprès du prestataire ; un versement n'est confirmé que sur résultat fiable du prestataire ; audit `ADMIN_PAYOUT_VERIFIED` |
| GET | `/admin/webhooks?provider=&result=matched\|not_found\|unprocessed&page=&limit=` | Événements webhook reçus |
| GET | `/admin/complaints?status=&category=&search=&page=&limit=` | Liste paginée des réclamations |
| GET | `/admin/complaints/:complaintId` | Détail + historique (`complaint_events`) |
| PATCH | `/admin/complaints/:complaintId` | `{ status?: 'NEW'\|'IN_PROGRESS'\|'WAITING_INFO'\|'RESOLVED'\|'REJECTED', note?, resolution? }` — résolution obligatoire si `RESOLVED`/`REJECTED` (`RESOLUTION_REQUIRED`), notification `COMPLAINT_UPDATED` à l'auteur, audit `ADMIN_COMPLAINT_UPDATED` |
| GET | `/admin/audit-logs?action=&entityType=&actorId=&search=&page=&limit=` | Journal d'audit paginé |

Codes d'erreur spécifiques : `ROLE_FORBIDDEN` (403), `SELF_MODIFICATION_FORBIDDEN` (400),
`LAST_ADMIN` (409), `RESOLUTION_REQUIRED` (400), `USER_DELETED` (409).

## Codes d'erreur courants

- `VALIDATION_ERROR` (400), `INVALID_PHONE` (400), `INVALID_OTP` (400), `OTP_EXPIRED` (400),
  `OTP_TOO_MANY_ATTEMPTS` (429), `RATE_LIMITED` (429)
- `UNAUTHORIZED` / `INVALID_TOKEN` (401), `SESSION_REVOKED` (401)
- `FORBIDDEN` / `NOT_GROUP_MEMBER` / `NOT_GROUP_OWNER` / `ACCOUNT_SUSPENDED` (403)
- `*_NOT_FOUND` (404)
- `CONFLICT` : `CYCLE_LOCKED`, `CYCLE_NOT_PROPOSED`, `CYCLE_NOT_READY`, `CYCLE_ALREADY_STARTED`,
  `CYCLE_IN_PROGRESS`, `TURNS_NOT_COMPLETED`, `PAYMENT_ALREADY_PENDING`,
  `CONTRIBUTION_ALREADY_PAID`, `PAYMENT_METHOD_REQUIRED`, `COLLECTION_INCOMPLETE`,
  `PAYOUT_IN_PROGRESS`, `NOT_ENOUGH_MEMBERS`, `MEMBER_WITHOUT_HEADS`…
- `WEBHOOK_SIGNATURE_MISSING` / `WEBHOOK_INVALID_SIGNATURE` (401), `WEBHOOK_UNKNOWN_PROVIDER` (404)
