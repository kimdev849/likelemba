import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Button, Card, EmptyState, ErrorState, ListCard, LoadingState } from '@/components/ui';
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDateTime } from '@/utils/format';
import type { Notification } from '@/types/api';

function iconFor(type: string): keyof typeof Ionicons.glyphMap {
  if (type.startsWith('PAYMENT')) return 'card-outline';
  if (type.startsWith('PAYOUT') || type === 'COLLECTION_COMPLETE' || type === 'TURN_APPROACHING') return 'wallet-outline';
  if (type === 'CONTRIBUTION_LATE' || type === 'REMINDER') return 'alarm-outline';
  if (type === 'ANNOUNCEMENT') return 'megaphone-outline';
  if (type.startsWith('INVITATION') || type === 'MEMBER_JOINED' || type === 'CYCLE_PROPOSED') return 'people-outline';
  if (type === 'SECURITY_ALERT') return 'shield-checkmark-outline';
  return 'notifications-outline';
}

export default function NotificationsScreen() {
  const router = useRouter();
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();

  const onPress = (n: Notification) => {
    if (!n.readAt) markRead.mutate(n.id);
    const data = n.data as { groupId?: string; paymentId?: string; payoutId?: string } | null;
    if (data?.paymentId) router.push(`/payments/${data.paymentId}`);
    else if (data?.payoutId) router.push(`/payouts/${data.payoutId}`);
    else if (data?.groupId) router.push(`/groups/${data.groupId}`);
  };

  if (notifications.isLoading && !notifications.data) {
    return (
      <Screen scroll={false} header={<Header title="Notifications" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (notifications.isError && !notifications.data) {
    return (
      <Screen scroll={false} header={<Header title="Notifications" back />}>
        <ErrorState message={errorMessage(notifications.error)} onRetry={() => notifications.refetch()} />
      </Screen>
    );
  }
  const list = notifications.data?.notifications ?? [];
  const unread = notifications.data?.unreadCount ?? 0;

  return (
    <Screen
      header={
        <Header
          title="Notifications"
          subtitle={unread > 0 ? `${unread} non lue${unread > 1 ? 's' : ''}` : 'Tout est à jour'}
          back
          right={
            unread > 0 ? (
              <Button title="Tout lire" size="sm" variant="ghost" onPress={() => markAll.mutate()} loading={markAll.isPending} />
            ) : undefined
          }
        />
      }
      refreshControl={
        <RefreshControl
          refreshing={notifications.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void notifications.refetch();
          }}
        />
      }
    >
      {list.length === 0 ? (
        <Card variant="flat">
          <EmptyState
            icon="notifications-off-outline"
            title="Aucune notification"
            message="Tes alertes de cotisation, de paiement et de cagnotte apparaîtront ici."
          />
        </Card>
      ) : (
        <ListCard>
          {list.map((n) => (
            <Pressable
              key={n.id}
              onPress={() => onPress(n)}
              style={({ pressed }) => [
                styles.row,
                !n.readAt && styles.rowUnread,
                pressed && { backgroundColor: colors.surfaceSubtle },
              ]}
            >
              <View style={[styles.iconWrap, !n.readAt && { backgroundColor: colors.primaryLight }]}>
                <Ionicons name={iconFor(n.type)} size={18} color={!n.readAt ? colors.primary : colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, !n.readAt && { fontWeight: '700' }]}>{n.title}</Text>
                <Text style={styles.message}>{n.message}</Text>
                <Text style={styles.date}>{formatDateTime(n.createdAt)}</Text>
              </View>
              {!n.readAt ? <View style={styles.dot} /> : null}
            </Pressable>
          ))}
        </ListCard>
      )}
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
  rowUnread: {
    backgroundColor: colors.surfaceUnread,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...typography.bodyStrong, color: colors.text },
  message: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  date: { ...typography.small, color: colors.textMuted, marginTop: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 6 },
});
