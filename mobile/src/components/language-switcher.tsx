import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useI18n, useT, type Language } from '@/i18n';
import { colors, radius, typography } from '@/theme';

const LANGUAGES: Language[] = ['fr', 'en'];

/** Compact, discreet language control integrated in the profile footer. */
export function LanguageSwitcher() {
  const language = useI18n((s) => s.language);
  const setLanguage = useI18n((s) => s.setLanguage);
  const t = useT();

  return (
    <View
      style={styles.wrap}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('languageLabel')}
    >
      <Ionicons name="globe-outline" size={14} color={colors.textMuted} />
      {LANGUAGES.map((lang, index) => {
        const active = language === lang;
        return (
          <React.Fragment key={lang}>
            {index > 0 ? <View style={styles.sep} /> : null}
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              hitSlop={6}
              onPress={() => {
                if (!active) setLanguage(lang);
              }}
              style={({ pressed }) => [styles.option, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.optionText, active && styles.optionTextActive]}>
                {lang === 'fr' ? t('french') : t('english')}
              </Text>
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  option: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  optionText: {
    ...typography.small,
    color: colors.textMuted,
  },
  optionTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  sep: {
    width: StyleSheet.hairlineWidth,
    height: 12,
    backgroundColor: colors.border,
  },
});
