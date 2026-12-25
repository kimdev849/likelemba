import { useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

export type Language = 'fr' | 'en';

const STORAGE_KEY = 'likelemba.language';

const fr = {
  tabHome: 'Accueil',
  tabGroups: 'Groupes',
  tabPayments: 'Paiements',
  tabProfile: 'Profil',

  loading: 'Chargement…',
  errorTitle: 'Impossible de charger',
  retry: 'Réessayer',
  cancel: 'Annuler',
  confirm: 'Confirmer',
  close: 'Fermer',

  hello: 'Bonjour',
  openProfileA11y: 'Ouvrir mon profil',
  notificationsA11y: 'Notifications',
  toPay: 'À régler',
  groupSingular: '{count} groupe',
  groupPlural: '{count} groupes',
  newGroup: 'Nouveau groupe',
  history: 'Historique',
  nextPayout: 'Prochaine cagnotte',
  turnOf: 'Tour {turn}/{total}',
  scheduledOn: '{group} — prévu le {date}',
  collected: 'Collecté : {amount}',
  dueSection: 'À payer',
  allUpTitle: 'Tout est à jour',
  allUpMessage: 'Aucune cotisation en attente.',
  contributionMeta: 'Tour {turn} — échéance le {date} — {heads}',
  headSingular: '{count} tête',
  headPlural: '{count} têtes',
  alreadyPaid: 'Déjà payé : {amount}',
  viewPayment: 'Voir le paiement',
  pay: 'Payer',
  seeAll: 'Tout voir',
  myGroups: 'Mes groupes',
  noActiveGroupTitle: 'Aucun groupe actif',
  noActiveGroupMessage: 'Créez ou rejoignez un groupe.',
  createGroup: 'Créer un groupe',
  memberSingular: '{count} membre',
  memberPlural: '{count} membres',
  ownerSuffix: ' — Responsable',

  groupsTitle: 'Mes groupes',
  create: 'Créer',
  filterAll: 'Tous',
  filterActive: 'Actifs',
  filterPending: 'En attente',
  filterCompleted: 'Terminés',
  roleOwner: 'Responsable',
  roleMember: 'Membre',
  perHead: '/ tête',
  nextDue: 'Prochaine échéance : {date}',
  seeDetails: 'Voir les détails',
  noGroupTitle: 'Aucun groupe',
  noGroupFilteredTitle: 'Aucun groupe dans cette catégorie',
  noGroupMessage: 'Créez ou rejoignez un groupe.',
  noGroupFilteredMessage: 'Aucun résultat pour ce filtre.',

  paymentsTitle: 'Paiements',
  paymentsSubtitle: 'Historique de vos opérations.',
  filterEverything: 'Tout',
  filterContributions: 'Cotisations',
  filterPayouts: 'Versements',
  filterFailed: 'Échoués',
  noOperationTitle: 'Aucune opération',
  noOperationMessage: 'Vos paiements apparaîtront ici.',
  payout: 'Cagnotte',
  contribution: 'Cotisation',
  groupFallback: 'Groupe',
  turnSuffix: ' • Tour {turn}',

  profileTitle: 'Profil',
  edit: 'Modifier',
  editProfileA11y: 'Modifier mon profil',
  accountPayments: 'Compte et paiements',
  paymentMethods: 'Moyens de paiement',
  paymentMethodsSub: 'Numéros Mobile Money vérifiés',
  notificationPrefs: 'Notifications',
  notificationPrefsSub: 'Préférences d’alertes',
  changePhone: 'Changer de numéro',
  changePhoneSub: 'Vérifié par code SMS',
  assistance: 'Assistance',
  support: 'Support et réclamations',
  supportSub: 'Suivre ou signaler un problème',
  privacy: 'Confidentialité et sécurité',
  privacySub: 'Protection des données et paiements',
  logout: 'Se déconnecter',
  logoutTitle: 'Déconnexion',
  logoutMessage: 'Voulez-vous vous déconnecter de LIKELEMBA+ ?',
  logoutConfirm: 'Se déconnecter',
  version: 'LIKELEMBA+ — Version 1.0.0',
  languageLabel: 'Langue',
  french: 'Français',
  english: 'English',
} as const;

export type TranslationKey = keyof typeof fr;

const en: Record<TranslationKey, string> = {
  tabHome: 'Home',
  tabGroups: 'Groups',
  tabPayments: 'Payments',
  tabProfile: 'Profile',

  loading: 'Loading…',
  errorTitle: 'Unable to load',
  retry: 'Try again',
  cancel: 'Cancel',
  confirm: 'Confirm',
  close: 'Close',

  hello: 'Hello',
  openProfileA11y: 'Open my profile',
  notificationsA11y: 'Notifications',
  toPay: 'To pay',
  groupSingular: '{count} group',
  groupPlural: '{count} groups',
  newGroup: 'New group',
  history: 'History',
  nextPayout: 'Next payout',
  turnOf: 'Round {turn}/{total}',
  scheduledOn: '{group} — due on {date}',
  collected: 'Collected: {amount}',
  dueSection: 'To pay',
  allUpTitle: 'All caught up',
  allUpMessage: 'No pending contribution.',
  contributionMeta: 'Round {turn} — due on {date} — {heads}',
  headSingular: '{count} share',
  headPlural: '{count} shares',
  alreadyPaid: 'Already paid: {amount}',
  viewPayment: 'View payment',
  pay: 'Pay',
  seeAll: 'See all',
  myGroups: 'My groups',
  noActiveGroupTitle: 'No active group',
  noActiveGroupMessage: 'Create or join a group.',
  createGroup: 'Create a group',
  memberSingular: '{count} member',
  memberPlural: '{count} members',
  ownerSuffix: ' — Owner',

  groupsTitle: 'My groups',
  create: 'Create',
  filterAll: 'All',
  filterActive: 'Active',
  filterPending: 'Pending',
  filterCompleted: 'Completed',
  roleOwner: 'Owner',
  roleMember: 'Member',
  perHead: '/ share',
  nextDue: 'Next due: {date}',
  seeDetails: 'View details',
  noGroupTitle: 'No group',
  noGroupFilteredTitle: 'No group in this category',
  noGroupMessage: 'Create or join a group.',
  noGroupFilteredMessage: 'No result for this filter.',

  paymentsTitle: 'Payments',
  paymentsSubtitle: 'Your transaction history.',
  filterEverything: 'All',
  filterContributions: 'Contributions',
  filterPayouts: 'Payouts',
  filterFailed: 'Failed',
  noOperationTitle: 'No transaction',
  noOperationMessage: 'Your payments will appear here.',
  payout: 'Payout',
  contribution: 'Contribution',
  groupFallback: 'Group',
  turnSuffix: ' • Round {turn}',

  profileTitle: 'Profile',
  edit: 'Edit',
  editProfileA11y: 'Edit my profile',
  accountPayments: 'Account and payments',
  paymentMethods: 'Payment methods',
  paymentMethodsSub: 'Verified Mobile Money numbers',
  notificationPrefs: 'Notifications',
  notificationPrefsSub: 'Alert preferences',
  changePhone: 'Change number',
  changePhoneSub: 'Verified by SMS code',
  assistance: 'Support',
  support: 'Support and claims',
  supportSub: 'Track or report a problem',
  privacy: 'Privacy and security',
  privacySub: 'Data and payment protection',
  logout: 'Sign out',
  logoutTitle: 'Sign out',
  logoutMessage: 'Do you want to sign out of LIKELEMBA+?',
  logoutConfirm: 'Sign out',
  version: 'LIKELEMBA+ — Version 1.0.0',
  languageLabel: 'Language',
  french: 'Français',
  english: 'English',
};

const dictionaries: Record<Language, Record<TranslationKey, string>> = { fr, en };

type I18nState = {
  language: Language;
  setLanguage: (language: Language) => void;
  hydrate: () => Promise<void>;
};

export const useI18n = create<I18nState>((set) => ({
  language: 'fr',

  setLanguage(language) {
    set({ language });
    void AsyncStorage.setItem(STORAGE_KEY, language).catch(() => undefined);
  },

  async hydrate() {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored === 'fr' || stored === 'en') set({ language: stored });
    } catch {
      // Keep the default language when storage is unavailable.
    }
  },
}));

export function useT() {
  const language = useI18n((s) => s.language);
  return useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => {
      let text: string = dictionaries[language][key] ?? fr[key];
      if (params) {
        for (const name of Object.keys(params)) {
          text = text.replace(`{${name}}`, String(params[name]));
        }
      }
      return text;
    },
    [language],
  );
}
