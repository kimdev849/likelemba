import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Card, ConfirmDialog, ListCard, MenuRow, SectionTitle } from '@/components/ui';
import { LanguageSwitcher } from '@/components/language-switcher';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, radius, spacing, typography } from '@/theme';
import { initiatorName } from '@/utils/format';

export default function ProfileScreen() {
  const router = useRouter();
  const t = useT();
  const user = useAuth((s) => s.user);
  const signOut = useAuth((s) => s.signOut);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleSignOut = async () => {
    setLoggingOut(true);
    try {
      await signOut();
    } finally {
      setLoggingOut(false);
      setConfirmLogout(false);
    }
  };

  const initials = `${(user?.firstName?.[0] ?? '?').toUpperCase()}${(user?.lastName?.[0] ?? '').toUpperCase()}`;

  return (
    <Screen inTab>
      <View style={styles.brandRow}>
        <Image
          source={require('../../../assets/splash-icon.png')}
          style={styles.brandLogo}
          resizeMode="contain"
          accessibilityLabel="LIKELEMBA+"
        />
        <Text style={styles.overline}>LIKELEMBA+</Text>
      </View>
      <Text style={styles.title}>{t('profileTitle')}</Text>

      <Card variant="tinted" style={styles.identityCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.identityText}>
          <Text style={styles.name} numberOfLines={1}>
            {initiatorName(user?.firstName, user?.lastName)}
          </Text>
          <Text style={styles.phone}>{user?.phone ?? ''}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('editProfileA11y')}
          hitSlop={6}
          onPress={() => router.push('/settings/edit-profile')}
          style={({ pressed }) => [styles.editBtn, pressed && { opacity: 0.75 }]}
        >
          <Ionicons name="create-outline" size={16} color={colors.primaryDark} />
          <Text style={styles.editBtnText}>{t('edit')}</Text>
        </Pressable>
      </Card>

      <SectionTitle>{t('accountPayments')}</SectionTitle>
      <ListCard>
        <MenuRow
          icon="card-outline"
          title={t('paymentMethods')}
          subtitle={t('paymentMethodsSub')}
          onPress={() => router.push('/settings/payment-methods')}
        />
        <MenuRow
          icon="notifications-outline"
          title={t('notificationPrefs')}
          subtitle={t('notificationPrefsSub')}
          onPress={() => router.push('/settings/notifications')}
        />
        <MenuRow
          icon="phone-portrait-outline"
          title={t('changePhone')}
          subtitle={t('changePhoneSub')}
          onPress={() => router.push('/settings/phone')}
        />
      </ListCard>

      <SectionTitle>{t('assistance')}</SectionTitle>
      <ListCard>
        <MenuRow
          icon="help-buoy-outline"
          title={t('support')}
          subtitle={t('supportSub')}
          onPress={() => router.push('/support')}
        />
        <MenuRow
          icon="shield-checkmark-outline"
          title={t('privacy')}
          subtitle={t('privacySub')}
          onPress={() => router.push('/settings/privacy')}
        />
      </ListCard>

      <ListCard>
        <MenuRow
          icon="log-out-outline"
          title={t('logout')}
          tone="danger"
          onPress={() => setConfirmLogout(true)}
        />
      </ListCard>

      <View style={styles.footer}>
        <Text style={styles.version}>{t('version')}</Text>
        <LanguageSwitcher />
      </View>

      <ConfirmDialog
        visible={confirmLogout}
        title={t('logoutTitle')}
        message={t('logoutMessage')}
        confirmLabel={t('logoutConfirm')}
        destructive
        loading={loggingOut}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => void handleSignOut()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brandLogo: { width: 20, height: 20 },
  overline: { ...typography.overline, color: colors.textMuted },
  title: { ...typography.title, color: colors.text, marginTop: 2, marginBottom: spacing.lg },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surface,
  },
  avatarText: { color: colors.white, fontSize: 19, fontWeight: '700' },
  identityText: { flex: 1 },
  name: { ...typography.subheading, color: colors.text },
  phone: { ...typography.caption, ...typography.tabular, color: colors.textSecondary, marginTop: 2 },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryBorder,
  },
  editBtnText: { ...typography.smallStrong, color: colors.primaryDark },
  footer: {
    alignItems: 'center',
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  version: { ...typography.small, color: colors.textMuted },
});
