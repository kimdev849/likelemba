import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

vi.mock('@/store/network', () => ({
  useNetwork: {
    getState: () => ({
      setOnline: () => undefined,
      setOffline: () => undefined,
      isOffline: false,
    }),
  },
}));

import AsyncStorageStub from '@/test/async-storage-stub';
import fr from './locales/fr';
import en from './locales/en';
import { errorText, t, translate, useI18n } from './index';
import { ApiError, errorMessage } from '@/services/http';
import { contributionStatus, groupStatus, paymentStatus } from '@/utils/status';
import { formatDate, frequencyLabel } from '@/utils/format';

beforeEach(async () => {
  await AsyncStorageStub.clear();
  useI18n.setState({ language: 'fr' });
});

describe('i18n', () => {
  it('a les mêmes clés en français et en anglais', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
  });

  it('remplit les paramètres et garde la langue par défaut en français', () => {
    expect(translate('fr', 'paymentReference', { ref: 'PAY-1' })).toBe('Référence PAY-1');
    expect(translate('en', 'paymentReference', { ref: 'PAY-1' })).toBe('Reference PAY-1');
    expect(t('tabHome')).toBe('Accueil');
    expect(t('doesNotExist' as never)).toBe('doesNotExist');
  });

  it('change immédiatement les textes dynamiques quand la langue change', () => {
    expect(groupStatus('ACTIVE').label).toBe('Actif');
    expect(contributionStatus('PAID').label).toBe('Payé');
    expect(frequencyLabel('WEEKLY')).toBe('Chaque semaine');
    expect(formatDate('2026-01-12')).toBe('12 janvier 2026');

    useI18n.getState().setLanguage('en');

    expect(t('tabHome')).toBe('Home');
    expect(groupStatus('ACTIVE').label).toBe('Active');
    expect(contributionStatus('PAID').label).toBe('Paid');
    expect(frequencyLabel('WEEKLY')).toBe('Every week');
    expect(formatDate('2026-01-12')).toBe('12 January 2026');
  });

  it('conserve la langue après fermeture et réouverture (hydrate)', async () => {
    useI18n.getState().setLanguage('en');
    await Promise.resolve();

    useI18n.setState({ language: 'fr' });
    expect(t('tabHome')).toBe('Accueil');

    await useI18n.getState().hydrate();
    expect(useI18n.getState().language).toBe('en');
    expect(t('tabHome')).toBe('Home');
  });

  it('ignore une valeur stockée invalide', async () => {
    await AsyncStorageStub.setItem('likelemba.language', 'de');
    await useI18n.getState().hydrate();
    expect(useI18n.getState().language).toBe('fr');
  });

  it('traduit les erreurs API par code dans les deux langues', () => {
    expect(errorText('INVALID_CREDENTIALS', 'fr')).toBe('Numéro de téléphone ou mot de passe incorrect.');
    expect(errorText('INVALID_CREDENTIALS', 'en')).toBe('Wrong phone number or password.');
    expect(errorText('CODE_INCONNU', 'en')).toBeNull();

    useI18n.getState().setLanguage('en');
    const apiError = new ApiError(400, 'PASSWORD_NOT_SET', 'Message serveur en français');
    expect(errorMessage(apiError)).toBe('This account has no password. Create a new account or contact support.');
    expect(errorMessage(apiError)).not.toContain('français');

    useI18n.getState().setLanguage('fr');
    expect(errorMessage(apiError)).toBe("Ce compte n'a pas de mot de passe. Créez un nouveau compte ou contactez le support.");
    expect(errorMessage(new ApiError(400, 'CODE_INCONNU', 'x'))).toBe('Une erreur est survenue. Réessayez plus tard.');
    expect(errorMessage(new Error('Network request failed'))).toBe('Une erreur est survenue. Réessayez plus tard.');
  });

  it('couvre les statuts de paiement et de versement dans les deux langues', () => {
    expect(paymentStatus('PENDING').label).toBe('En attente de confirmation');
    useI18n.getState().setLanguage('en');
    expect(paymentStatus('PENDING').label).toBe('Awaiting confirmation');
  });
});
