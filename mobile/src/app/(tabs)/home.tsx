import React from 'react';
import { Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  HomeSkeleton,
  ListCard,
  SectionTitle,
} from '@/components/ui';
import { useHome } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDate, formatFcfa } from '@/utils/format';
import { contributionStatus, groupStatus } from '@/utils/status';

export default function HomeScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const home = useHome();
  const t = useT();

  if (home.isLoading && !home.data) {
    return (
      <Screen inTab>
        <HomeSkeleton />
      </Screen>
    );
  }
  if (home.isError && !home.data) {
    return (
      <Screen inTab>
        <ErrorState message={errorMessage(home.error)} onRetry={() => home.refetch()} />
      </Screen>
    );
  }
  const data = home.data;
  if (!data) return null;

  const initials = `${(user?.firstName?.[0] ?? '').toUpperCase()}${(user?.lastName?.[0] ?? '').toUpperCase()}` || 'L+';

  return (
    <Screen
      inTab
      refreshControl={
        <RefreshControl
          refreshing={home.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void home.refetch();
          }}
        />
      }
    >
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('openProfileA11y')}
          onPress={() => router.push('/(tabs)/profile')}
          style={styles.avatar}
        >
          <Text style={styles.avatarText}>{initials}</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <View style={styles.brandRow}>
            <Image
              source={require('../../../assets/icon.png')}
              style={styles.brandLogo}
              resizeMode="contain"
              accessibilityLabel="LIKELEMBA+"
            />
            <Text style={styles.overline}>LIKELEMBA+</Text>
          </View>
          <Text style={styles.hello} numberOfLines={1}>
            {t('hello')}
            {user?.firstName ? `, ${user.firstName}` : ''}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('notificationsA11y')}
          hitSlop={6}
          style={({ pressed }) => [styles.bell, pressed && { opacity: 0.75 }]}
          onPress={() => router.push('/notifications')}
        >
          <Ionicons name="notifications-outline" size={21} color={colors.text} />
          {data.unreadNotifications > 0 ? (
            <View style={styles.bellDot}>
              <Text style={styles.bellDotText}>
                {data.unreadNotifications > 9 ? '9+' : data.unreadNotifications}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* Primary balance / next action hero card */}
      <Card variant="hero" style={styles.heroCard}>
        <View style={styles.rowBetween}>
          <Text style={styles.heroLabel}>{t('toPay')}</Text>
          <View style={styles.heroPill}>
            <Text style={styles.heroPillText}>
              {t(data.summary.activeGroupsCount > 1 ? 'groupPlural' : 'groupSingular', {
                count: data.summary.activeGroupsCount,
              })}
            </Text>
          </View>
        </View>
        <Text style={styles.heroAmount}>{formatFcfa(data.summary.nextContributionsTotal)}</Text>
        <View style={styles.heroDivider} />
        <View style={styles.heroFooter}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/groups/new')}
            style={({ pressed }) => [styles.heroAction, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="add-circle-outline" size={18} color={colors.white} />
            <Text style={styles.heroActionText}>{t('newGroup')}</Text>
          </Pressable>
          <View style={styles.heroVertDivider} />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/(tabs)/payments')}
            style={({ pressed }) => [styles.heroAction, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="receipt-outline" size={17} color={colors.white} />
            <Text style={styles.heroActionText}>{t('history')}</Text>
          </Pressable>
        </View>
      </Card>

      {data.summary.nextPayout ? (
        <Card variant="tinted" style={styles.payoutCard}>
          <View style={styles.rowBetween}>
            <View style={styles.payoutTitleRow}>
              <Ionicons name="wallet-outline" size={18} color={colors.primaryDark} />
              <Text style={styles.payoutLabel}>{t('nextPayout')}</Text>
            </View>
            <Text style={styles.payoutMeta}>
              {t('turnOf', {
                turn: data.summary.nextPayout.turnNumber,
                total: data.summary.nextPayout.totalTurns,
              })}
            </Text>
          </View>
          <Text style={styles.payoutAmount}>{formatFcfa(data.summary.nextPayout.amount)}</Text>
          <Text style={styles.payoutSub}>
            {t('scheduledOn', {
              group: data.summary.nextPayout.groupName,
              date: formatDate(data.summary.nextPayout.scheduledDate),
            })}
          </Text>
          <Text style={styles.payoutHint}>
            {t('collected', { amount: formatFcfa(data.summary.nextPayout.netCollected) })}
          </Text>
        </Card>
      ) : null}

      <SectionTitle>{t('dueSection')}</SectionTitle>
      {data.nextContributions.length === 0 ? (
        <Card variant="flat">
          <EmptyState
            icon="checkmark-done-outline"
            title={t('allUpTitle')}
            message={t('allUpMessage')}
          />
        </Card>
      ) : (
        data.nextContributions.map((c) => {
          const st = contributionStatus(c.status);
          return (
            <Card key={`${c.groupId}-${c.periodId}`}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {c.groupName}
                </Text>
                <Badge display={st} small />
              </View>
              <Text style={styles.small}>
                {t('contributionMeta', {
                  turn: c.periodNumber,
                  date: formatDate(c.dueDate),
                  heads: t(c.headsCount > 1 ? 'headPlural' : 'headSingular', { count: c.headsCount }),
                })}
              </Text>
              <View style={styles.amountRow}>
                <Text style={styles.amount}>{formatFcfa(c.amountDue)}</Text>
                {c.amountPaid > 0 ? (
                  <Text style={styles.paidHint}>
                    {t('alreadyPaid', { amount: formatFcfa(c.amountPaid) })}
                  </Text>
                ) : null}
              </View>
              <View style={{ marginTop: spacing.md }}>
                {c.pendingPaymentId ? (
                  <Button
                    title={t('viewPayment')}
                    variant="secondary"
                    size="sm"
                    icon="time-outline"
                    onPress={() => router.push(`/payments/${c.pendingPaymentId}`)}
                  />
                ) : (
                  <Button
                    title={t('pay')}
                    size="sm"
                    icon="card-outline"
                    onPress={() =>
                      router.push({
                        pathname: '/payments/checkout',
                        params: { contributionIds: c.contributionIds.join(','), groupId: c.groupId },
                      })
                    }
                  />
                )}
              </View>
            </Card>
          );
        })
      )}

      <SectionTitle
        right={
          data.recentGroups.length > 0 ? (
            <Pressable hitSlop={8} onPress={() => router.push('/(tabs)/groups')}>
              <Text style={styles.link}>{t('seeAll')}</Text>
            </Pressable>
          ) : undefined
        }
      >
        {t('myGroups')}
      </SectionTitle>
      {data.recentGroups.length === 0 ? (
        <Card variant="flat">
          <EmptyState
            icon="people-outline"
            title={t('noActiveGroupTitle')}
            message={t('noActiveGroupMessage')}
          />
          <Button title={t('createGroup')} onPress={() => router.push('/groups/new')} />
        </Card>
      ) : (
        <ListCard>
          {data.recentGroups.map((g) => (
            <Pressable
              key={g.id}
              onPress={() => router.push(`/groups/${g.id}`)}
              style={({ pressed }) => [styles.groupRow, pressed && { backgroundColor: colors.surfaceSubtle }]}
            >
              <View style={styles.groupIcon}>
                <Ionicons name="people-outline" size={18} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupName} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={styles.groupMeta}>
                  {t(g.membersCount > 1 ? 'memberPlural' : 'memberSingular', { count: g.membersCount })}
                  {g.role === 'OWNER' ? t('ownerSuffix') : ''}
                </Text>
              </View>
              <Badge display={groupStatus(g.status)} small />
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
        </ListCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...typography.captionStrong, color: colors.primaryDark },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brandLogo: { width: 18, height: 18 },
  overline: { ...typography.overline, color: colors.textMuted },
  hello: { ...typography.heading, color: colors.text },
  bell: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  bellDot: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.background,
  },
  bellDotText: { color: colors.white, fontSize: 10, fontWeight: '700' },
  heroCard: { padding: spacing.xl, marginBottom: spacing.md },
  heroLabel: { ...typography.caption, color: colors.whiteMuted, flex: 1 },
  heroPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.whiteSubtle,
  },
  heroPillText: { ...typography.smallStrong, color: colors.white },
  heroAmount: { ...typography.amountLg, fontSize: 30, lineHeight: 36, color: colors.white, marginTop: spacing.xs },
  heroDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.whiteBorder, marginVertical: spacing.lg },
  heroFooter: { flexDirection: 'row', alignItems: 'center' },
  heroAction: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 4 },
  heroActionText: { ...typography.captionStrong, color: colors.white },
  heroVertDivider: { width: StyleSheet.hairlineWidth, height: 18, backgroundColor: colors.whiteBorder },
  payoutCard: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  payoutTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payoutLabel: { ...typography.captionStrong, color: colors.primaryDark },
  payoutMeta: { ...typography.smallStrong, color: colors.primary },
  payoutAmount: { ...typography.amount, color: colors.primaryDark, marginTop: spacing.xs },
  payoutSub: { ...typography.caption, color: colors.primaryDark, marginTop: 2 },
  payoutHint: { ...typography.small, color: colors.primary, marginTop: 2 },
  cardTitle: { ...typography.subheading, color: colors.text, flex: 1 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.sm, gap: spacing.sm },
  amount: { ...typography.amount, color: colors.text },
  paidHint: { ...typography.small, color: colors.textSecondary },
  small: { ...typography.caption, color: colors.textSecondary, marginTop: 3 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  link: { ...typography.captionStrong, color: colors.primary },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  groupIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupName: { ...typography.bodyStrong, color: colors.text },
  groupMeta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
});
