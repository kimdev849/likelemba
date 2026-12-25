import { useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import fr from './locales/fr';
import en from './locales/en';
import { ERROR_MESSAGES } from './errors';

export type Language = 'fr' | 'en';
export type TranslationKey = keyof typeof fr;
export type TranslationParams = Record<string, string | number>;

const STORAGE_KEY = 'likelemba.language';

const dictionaries: Record<Language, Record<TranslationKey, string>> = { fr, en };

function fillParams(text: string, params?: TranslationParams): string {
  if (!params) return text;
  let result = text;
  for (const name of Object.keys(params)) {
    result = result.replace(`{${name}}`, String(params[name]));
  }
  return result;
}

export function translate(language: Language, key: TranslationKey, params?: TranslationParams): string {
  const text = dictionaries[language]?.[key] ?? fr[key] ?? key;
  return fillParams(text, params);
}

/** Locale tag used by date/number formatters and the Accept-Language header. */
export function localeTag(language: Language = useI18n.getState().language): string {
  return language === 'en' ? 'en-US' : 'fr-FR';
}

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

/** Translation helper usable outside React (utils, services). */
export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(useI18n.getState().language, key, params);
}

export function useT() {
  const language = useI18n((s) => s.language);
  return useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(language, key, params),
    [language],
  );
}

/** Translate an API error code; returns null when the code is unknown. */
export function errorText(code: string | null | undefined, language?: Language): string | null {
  if (!code) return null;
  const entry = ERROR_MESSAGES[code];
  if (!entry) return null;
  return entry[language ?? useI18n.getState().language];
}
