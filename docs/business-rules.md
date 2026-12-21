# Règles métier

## Têtes, tours et cotisations

- **Tête = participation = 1 cotisation par échéance = 1 tour.**
- Le **total des tours** d'un cycle est égal au **total des têtes** du cycle.
- La cotisation d'un membre pour une échéance = `nombre de têtes × montant par tête`.
- Un membre peut avoir plusieurs têtes (1 à 10 par attribution) ; chacune reçoit la cagnotte à
  son tour.
- La **cagnotte prévisionnelle** (`montant par tête × total têtes`) est une estimation : elle
  n'est jamais présentée comme collectée. Le montant réellement collecté vient des cotisations
  confirmées.
- Chaque tête est rattachée à une cotisation distincte (`contributions.head_id`), ce qui permet
  les paiements partiels (ex. 1 tête payée sur 2).

## Cycle de vie d'un groupe et d'un cycle

1. **Création du groupe** (statut `DRAFT`), le créateur est `OWNER` et membre actif.
2. **Conditions du cycle** : montant par tête, fréquence (`DAILY`, `WEEKLY`, `BIWEEKLY`,
   `MONTHLY`), date de début (aujourd'hui ou plus tard), règle de retard libre (optionnelle).
   À la création du cycle, le responsable reçoit **1 tête par défaut** (modifiable).
3. **Invitations** : code court, expiration, nombre d'utilisations ; aperçu avant acceptation ;
   acceptation avec nombre de têtes ; refus possible ; révocation possible.
4. **Têtes et ordre des tours** : ajout/retrait de têtes, retrait possible seulement avant
   démarrage ; ordre **MANUAL** (liste de toutes les têtes) ou **RANDOM** (tirage au sort).
   Chaque définition d'ordre est tracée dans l'historique et l'audit.
5. **Validation** :
   - le responsable **propose** le cycle (`DRAFT → PENDING_VALIDATION`) : conditions, têtes et
     ordre complet requis, au moins 2 membres, chaque membre avec au moins 1 tête ;
   - chaque membre **confirme** sa participation ; quand tous ont confirmé → `READY` ;
   - le responsable **démarre** (`READY → ACTIVE`) : verrouillage des conditions, génération des
     périodes datées, des cotisations et des dates des tours ;
   - **fin** : quand tous les tours sont `PAID`, le responsable termine le cycle (`COMPLETED`).
     L'historique et le groupe restent consultables.
6. **Nouveau cycle** : possible uniquement si aucun cycle n'est en cours ; les têtes sont
   recopiées, le groupe repasse `DRAFT`, un nouvel ordre et une nouvelle validation sont requis.

Une fois le cycle proposé, les conditions, les têtes, l'ordre et le départ sont verrouillés.
Avant `ACTIVE`, un membre peut quitter le groupe (ses têtes et tours non démarrés sont retirés).

## Paiements Mobile Money

- Devise : FCFA (`XAF`), montants entiers.
- **Pas de double paiement** : un paiement `CREATED`/`INITIATED`/`PENDING` existant sur une
  cotisation bloque toute nouvelle initiation (`PAYMENT_ALREADY_PENDING`, avec l'identifiant du
  paiement en attente). Un paiement échoué ou expiré peut être retenté.
- **Un paiement en attente n'est jamais présenté comme réussi.**
- Un paiement est confirmé **uniquement** par un webhook signé ou une vérification de statut
  auprès du prestataire (`SUCCEEDED`).
- Statut terminal = définitif : un événement ultérieur (`FAILED` après `SUCCEEDED`) est ignoré,
  une cotisation payée n'est jamais créditée deux fois, les webhooks sont idempotents par
  `eventId`.
- Paiement échoué/expiré : aucune cotisation n'est confirmée ; les cotisations repassent
  `TO_PAY` (ou `LATE` si l'échéance est dépassée) ; notification `PAYMENT_FAILED`.
- Paiement partiel : seule la cotisation couverte passe `PAID` ; l'échéance n'est pas clôturée.
- Les frais opérateur et la commission sont calculés par le devis (`POST /payments/quote`)
  avant tout paiement. **Commission LIKELEMBA+ désactivée par défaut** (0 FCFA) : aucun taux
  n'est inventé. Si elle est activée (`COMMISSION_ENABLED=true`, `COMMISSION_RATE_BPS`), elle
  est affichée avant paiement et arrondie à l'entier inférieur (points de base : 100 bps = 1 %).
- Frais opérateur configurables (`PROVIDER_FEE_FLAT`, `PROVIDER_FEE_BPS`) ; 0 par défaut tant
  que le tarif contractuel n'est pas connu.
- Un seul groupe par paiement (un paiement couvre des cotisations d'un même groupe).

## Cagnottes (versements)

- Quand toutes les cotisations d'une période sont `PAID`, le tour passe
  `CONTRIBUTIONS_COMPLETE`, la période est clôturée et un versement `CREATED` est créé pour le
  bénéficiaire du tour, égal au **montant réellement collecté**.
- **Règle par défaut : versement uniquement si la collecte du tour est complète.** Aucune règle
  de collecte incomplète n'est inventée (aucun versement partiel).
- Seul le **bénéficiaire** peut demander le versement, sur un **numéro vérifié** (Mobile Money) ;
  sans numéro vérifié → `PAYMENT_METHOD_REQUIRED`.
- Le versement net = montant collecté − frais de versement du prestataire.
- Le versement n'est `SUCCEEDED` qu'après confirmation fiable (webhook ou vérification). Un
  versement en attente n'est jamais présenté comme versé.
- Échec de versement : le tour revient `CONTRIBUTIONS_COMPLETE`, le versement `FAILED` reste
  dans l'historique et peut être retenté.
- Versement réussi : le tour passe `PAID`, le tour suivant (s'il existe) devient `IN_PROGRESS`.

## Retards et rappels

- Une cotisation non payée dont l'échéance est dépassée passe `LATE` (tâche planifiée). Le
  membre et le responsable sont notifiés.
- **Aucune pénalité financière n'est inventée** : les règles de retard appartiennent au groupe
  (champ libre `lateRule`).
- Rappels : cotisations dues dans les 2 jours et tours approchant dans les 2 jours, une seule
  fois par événement (déduplication).

## Autorisations

- `MEMBER` : consulter ses groupes (membre actif uniquement), confirmer sa participation,
  payer ses cotisations, demander son versement, créer des réclamations.
- `OWNER` : conditions, invitations, têtes et ordre, propositions, démarrage, fin de cycle,
  annonces, transfert de responsabilité (hors cycle actif).
- `ADMIN` (phase 2) : lecture élargie des réclamations et paiements.
- Toute route vérifie l'appartenance au groupe côté serveur (`NOT_GROUP_MEMBER`,
  `NOT_GROUP_OWNER`). Un non-membre reçoit `403` sur les ressources d'un groupe.

## Notifications

- Types : invitations, cycle proposé/démarré/terminé, groupe prêt, rappels, retard, paiement
  confirmé/échoué, tour approchant, collecte complète, versement en attente/confirmé/échoué,
  annonce, alerte de sécurité.
- Respect des préférences utilisateur ; les alertes de sécurité et confirmations de paiement et
  de versement ne peuvent pas être désactivées.
- Chaque notification métier est dédupliquée (`dedupe_key`).

## Réclamations

- Catégories : paiement non reconnu, double débit, cagnotte non reçue, montant incorrect, tête
  mal attribuée, ordre des tours incorrect, accès au groupe, autre.
- Référence `REC-XXXXXX`, suivi par événements, visible uniquement par son auteur (et `ADMIN`).
