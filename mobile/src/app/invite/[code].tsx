import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, ErrorState, InfoBanner, KeyValue, LoadingState } from '@/components/ui';
import { useAcceptInvitation, useInvitationPreview } from '@/services/queries';
import { groupsApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDate, formatFcfa, frequencyLabel } from '@/utils/format';
import { useT } from '@/i18n';

export default function InvitationScreen() {
  const t = useT();
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code: string }>();
  const inviteCode = String(code ?? '');
  const authStatus = useAuth((s) => s.status);
  const preview = useInvitationPreview(authStatus === 'authenticated' ? inviteCode : undefined);
  const accept = useAcceptInvitation();
  const [headCount, setHeadCount] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);

  if (authStatus !== 'authenticated') {
    return (
      <Screen scroll={false} header={<Header title={t('invitationTitle')} back />}>
        <Card style={{ marginTop: spacing.lg }}>
          <Text style={styles.title}>{t('invitationSignInTitle')}</Text>
          <Text style={styles.muted}>{t('invitationSignInMsg')}</Text>
          <Button title={t('invitationSignInBtn')} onPress={() => router.replace('/(auth)/phone')} style={{ marginTop: spacing.md }} />
        </Card>
      </Screen>
    );
  }

  if (preview.isLoading && !preview.data) {
    return (
      <Screen scroll={false} header={<Header title={t('invitationTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (preview.isError || !preview.data) {
    return (
      <Screen scroll={false} header={<Header title={t('invitationTitle')} back />}>
        <ErrorState message={errorMessage(preview.error)} onRetry={() => preview.refetch()} />
      </Screen>
    );
  }
  const inv = preview.data.invitation;

  const onAccept = async () => {
    setError(null);
    try {
      const res = await accept.mutateAsync({ code: inviteCode, headCount });
      router.replace(`/groups/${res.group.id}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onDecline = async () => {
    setError(null);
    setDeclining(true);
    try {
      await groupsApi.declineInvitation(inviteCode);
      router.replace('/(tabs)/home');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDeclining(false);
    }
  };

  return (
    <Screen header={<Header title={t('invitationTitle')} subtitle={t('invitationCodeSub', { code: inv.code })} back />}>
      <ErrorBanner message={error} />
      <Card>
        <View style={styles.groupHead}>
          <View style={styles.iconWrap}>
            <Ionicons name="people" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{inv.group.name}</Text>
            <Text style={styles.muted}>
              {t('invitationInvitedBy', {
                owner: inv.group.ownerFirstName ?? t('invitationOwnerFallback'),
                members: t(inv.group.membersCount > 1 ? 'memberPlural' : 'memberSingular', { count: inv.group.membersCount }),
              })}
            </Text>
          </View>
        </View>
        {inv.group.description ? <Text style={[styles.muted, { marginTop: spacing.sm }]}>{inv.group.description}</Text> : null}
      </Card>

      {inv.conditions ? (
        <Card>
          <Text style={styles.cardTitle}>{t('invitationConditions')}</Text>
          <KeyValue label={t('invitationAmountPerHead')} value={formatFcfa(inv.conditions.amountPerHead)} strong tabular />
          <KeyValue label={t('invitationFrequency')} value={frequencyLabel(inv.conditions.frequency)} />
          <KeyValue label={t('invitationStartDate')} value={formatDate(inv.conditions.startDate)} />
          <KeyValue label={t('invitationTotalHeads')} value={String(inv.conditions.totalHeads)} tabular />
          {inv.conditions.lateRule ? <KeyValue label={t('invitationLateRule')} value={inv.conditions.lateRule} /> : null}
        </Card>
      ) : null}

      {inv.members.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>{t('invitationMembers')}</Text>
          {inv.members.map((m, index) => (
            <Text key={index} style={styles.muted}>
              {t('invitationMemberLine', {
                name: m.firstName ?? t('memberFallback'),
                heads: t(m.heads > 1 ? 'headPlural' : 'headSingular', { count: m.heads }),
              })}
            </Text>
          ))}
        </Card>
      ) : null}

      {inv.turnOrder.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>{t('invitationTurnOrder')}</Text>
          {inv.turnOrder.map((turn) => (
            <Text key={turn.turnNumber} style={styles.muted}>
              {t('invitationTurnLine', {
                turn: turn.turnNumber,
                name: `${turn.beneficiaryFirstName ?? ''} ${turn.beneficiaryLastName ?? ''}`.trim(),
              })}
            </Text>
          ))}
        </Card>
      ) : null}

      {!inv.canAccept ? (
        <InfoBanner
          message={
            inv.alreadyMember
              ? t('invitationAlreadyMember')
              : inv.status === 'EXPIRED'
                ? t('invitationExpired')
                : t('invitationUnusable')
          }
          tone="warning"
        />
      ) : (
        <Card>
          <Text style={styles.cardTitle}>{t('invitationHeadsTitle')}</Text>
          <Text style={styles.muted}>{t('invitationHeadsHelp')}</Text>
          <View style={styles.stepperRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('invitationRemoveHead')}
              onPress={() => setHeadCount((n) => Math.max(1, n - 1))}
              style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="remove" size={22} color={colors.primaryDark} />
            </Pressable>
            <Text style={styles.headCount}>{headCount}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('invitationAddHead')}
              onPress={() => setHeadCount((n) => Math.min(10, n + 1))}
              style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="add" size={22} color={colors.primaryDark} />
            </Pressable>
          </View>
          {inv.conditions ? (
            <Text style={styles.estimate}>
              {t('invitationEstimate', { amount: formatFcfa(inv.conditions.amountPerHead * headCount) })}
            </Text>
          ) : null}
          <Button title={t('invitationJoin')} onPress={onAccept} loading={accept.isPending} style={{ marginTop: spacing.md }} />
          <Button title={t('invitationDecline')} variant="ghost" onPress={onDecline} loading={declining} style={{ marginTop: spacing.xs }} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconWrap: { width: 42, height: 42, borderRadius: radius.sm, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.subheading, color: colors.text },
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.xs },
  muted: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xl, marginVertical: spacing.lg },
  stepBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primaryBorder, alignItems: 'center', justifyContent: 'center' },
  headCount: { ...typography.display, ...typography.tabular, color: colors.text, minWidth: 44, textAlign: 'center' },
  estimate: { ...typography.captionStrong, ...typography.tabular, color: colors.primaryDark, textAlign: 'center' },
});
