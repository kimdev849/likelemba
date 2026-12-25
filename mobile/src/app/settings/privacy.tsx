import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { ListCard } from '@/components/ui';
import { colors, radius, spacing, typography } from '@/theme';

const POINTS = [
  {
    icon: 'phone-portrait-outline' as const,
    title: 'Numéro vérifié',
    text: 'Chaque compte est lié à un numéro vérifié par code SMS. Les numéros affichés sont masqués (ex. +2420****567).',
  },
  {
    icon: 'lock-closed-outline' as const,
    title: 'Paiements protégés',
    text: 'Aucun paiement n’est confirmé sans réponse du prestataire Mobile Money. Un paiement en attente reste en attente.',
  },
  {
    icon: 'shield-checkmark-outline' as const,
    title: 'Aucune pénalité inventée',
    text: 'LIKELEMBA+ n’applique aucun frais de retard automatique. Seules les règles du groupe s’appliquent.',
  },
  {
    icon: 'information-circle-outline' as const,
    title: 'Commission transparente',
    text: 'La commission est désactivée par défaut. Si elle est activée, son montant est affiché avant chaque paiement.',
  },
  {
    icon: 'time-outline' as const,
    title: 'Historique conservé',
    text: 'La fin d’un cycle ne supprime pas le groupe : les cycles terminés et leurs opérations restent consultables.',
  },
  {
    icon: 'document-text-outline' as const,
    title: 'Actions sensibles tracées',
    text: 'Les changements de conditions, de responsable, de numéro ou de statut de paiement sont journalisés.',
  },
];

export default function PrivacyScreen() {
  return (
    <Screen header={<Header title="Confidentialité" subtitle="Protection de tes données et paiements" back />}>
      <ListCard>
        {POINTS.map((p) => (
          <View key={p.title} style={styles.row}>
            <View style={styles.iconWrap}>
              <Ionicons name={p.icon} size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{p.title}</Text>
              <Text style={styles.text}>{p.text}</Text>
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
