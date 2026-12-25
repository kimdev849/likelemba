import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNetwork } from '@/store/network';
import { useT } from '@/i18n';
import { colors, spacing, typography } from '@/theme';

/**
 * Slim Material banner shown right below the top safe area when offline
 * or when the API server cannot be reached. Zero animations, instant feedback.
 */
export function OfflineBanner() {
  const t = useT();
  const isOffline = useNetwork((s) => s.isOffline);
  const reason = useNetwork((s) => s.reason);
  const checking = useNetwork((s) => s.checking);
  const checkConnectivity = useNetwork((s) => s.checkConnectivity);

  if (!isOffline) return null;

  const isInternetLoss = reason === 'offline';

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={styles.banner}
    >
      <Ionicons
        name={isInternetLoss ? 'cloud-offline-outline' : 'warning-outline'}
        size={17}
        color={colors.white}
      />
      <Text style={styles.text} numberOfLines={1}>
        {isInternetLoss ? t('offlineNoInternet') : t('offlineServer')}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('offlineRetryA11y')}
        disabled={checking}
        onPress={() => void checkConnectivity()}
        hitSlop={8}
        style={({ pressed }) => [styles.action, pressed && { opacity: 0.75 }]}
      >
        {checking ? (
          <ActivityIndicator size="small" color={colors.white} />
        ) : (
          <Text style={styles.actionText}>{t('offlineRetry')}</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#26322C',
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    minHeight: 40,
  },
  text: {
    ...typography.captionStrong,
    color: colors.white,
    flex: 1,
  },
  action: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    minWidth: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    ...typography.captionStrong,
    color: '#A7DFC1',
  },
});
