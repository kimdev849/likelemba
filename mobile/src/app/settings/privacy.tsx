import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { ListCard } from '@/components/ui';
import { useT, type TranslationKey } from '@/i18n';
import { colors, radius, spacing, typography } from '@/theme';

const POINTS: Array<{ icon: keyof typeof Ionicons.glyphMap; title: TranslationKey; text: TranslationKey }> = [
  { icon: 'phone-portrait-outline', title: 'privacyP1Title', text: 'privacyP1Text' },
  { icon: 'lock-closed-outline', title: 'privacyP2Title', text: 'privacyP2Text' },
  { icon: 'shield-checkmark-outline', title: 'privacyP3Title', text: 'privacyP3Text' },
  { icon: 'information-circle-outline', title: 'privacyP4Title', text: 'privacyP4Text' },
  { icon: 'time-outline', title: 'privacyP5Title', text: 'privacyP5Text' },
  { icon: 'document-text-outline', title: 'privacyP6Title', text: 'privacyP6Text' },
];

export default function PrivacyScreen() {
  const t = useT();
  return (
    <Screen header={<Header title={t('privacyHeader')} subtitle={t('privacySubtitle')} back />}>
      <ListCard>
        {POINTS.map((p) => (
          <View key={p.title} style={styles.row}>
            <View style={styles.iconWrap}>
              <Ionicons name={p.icon} size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t(p.title)}</Text>
              <Text style={styles.text}>{t(p.text)}</Text>
            </View>
          </View>
        ))}
      </ListCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.bodyStrong, color: colors.text },
  text: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
});
