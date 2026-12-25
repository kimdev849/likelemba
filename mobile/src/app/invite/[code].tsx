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

export default function InvitationScreen() {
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
      <Screen scroll={false} header={<Header title="Invitation" back />}>
        <Card style={{ marginTop: spacing.lg }}>
          <Text style={styles.title}>Connecte-toi pour rejoindre le groupe</Text>
          <Text style={styles.muted}>Utilise le même numéro de téléphone que celui invité, puis reviens sur ce lien.</Text>
          <Button title="Se connecter" onPress={() => router.replace('/(auth)/phone')} style={{ marginTop: spacing.md }} />
        </Card>
      </Screen>
    );
  }

  if (preview.isLoading && !preview.data) {
    return (
      <Screen scroll={false} header={<Header title="Invitation" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (preview.isError || !preview.data) {
    return (
      <Screen scroll={false} header={<Header title="Invitation" back />}>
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
    <Screen header={<Header title="Invitation" subtitle={`Code ${inv.code}`} back />}>
      <ErrorBanner message={error} />
      <Card>
        <View style={styles.groupHead}>
          <View style={styles.iconWrap}>
            <Ionicons name="people" size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{inv.group.name}</Text>
            <Text style={styles.muted}>
              Invité par {inv.group.ownerFirstName ?? 'le responsable'} — {inv.group.membersCount} membre{inv.group.membersCount > 1 ? 's' : ''}
            </Text>
          </View>
        </View>
        {inv.group.description ? <Text style={[styles.muted, { marginTop: spacing.sm }]}>{inv.group.description}</Text> : null}
      </Card>

      {inv.conditions ? (
        <Card>
          <Text style={styles.cardTitle}>Conditions du cycle</Text>
          <KeyValue label="Montant par tête" value={formatFcfa(inv.conditions.amountPerHead)} strong tabular />
          <KeyValue label="Fréquence" value={frequencyLabel(inv.conditions.frequency)} />
          <KeyValue label="Date de début" value={formatDate(inv.conditions.startDate)} />
          <KeyValue label="Têtes actuelles" value={String(inv.conditions.totalHeads)} tabular />
          {inv.conditions.lateRule ? <KeyValue label="Règle de retard" value={inv.conditions.lateRule} /> : null}
        </Card>
      ) : null}

      {inv.members.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Membres</Text>
          {inv.members.map((m, index) => (
            <Text key={index} style={styles.muted}>
              {m.firstName ?? 'Membre'} — {m.heads} tête{m.heads > 1 ? 's' : ''}
            </Text>
          ))}
        </Card>
      ) : null}

      {inv.turnOrder.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Ordre des tours</Text>
          {inv.turnOrder.map((t) => (
            <Text key={t.turnNumber} style={styles.muted}>
              Tour {t.turnNumber} : {t.beneficiaryFirstName ?? ''} {t.beneficiaryLastName ?? ''}
            </Text>
          ))}
        </Card>
      ) : null}

      {!inv.canAccept ? (
        <InfoBanner
          message={
            inv.alreadyMember
              ? 'Tu es déjà membre de ce groupe.'
              : inv.status === 'EXPIRED'
                ? 'Cette invitation a expiré. Demande un nouveau code au responsable.'
                : 'Cette invitation n’est plus utilisable.'
          }
          tone="warning"
        />
      ) : (
        <Card>
          <Text style={styles.cardTitle}>Nombre de têtes</Text>
          <Text style={styles.muted}>Une tête correspond à une cotisation par échéance et à un tour pour recevoir la cagnotte.</Text>
          <View style={styles.stepperRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retirer une tête"
              onPress={() => setHeadCount((n) => Math.max(1, n - 1))}
              style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="remove" size={22} color={colors.primaryDark} />
            </Pressable>
            <Text style={styles.headCount}>{headCount}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ajouter une tête"
              onPress={() => setHeadCount((n) => Math.min(10, n + 1))}
              style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.75 }]}
            >
              <Ionicons name="add" size={22} color={colors.primaryDark} />
            </Pressable>
          </View>
          {inv.conditions ? (
            <Text style={styles.estimate}>
              Cotisation par échéance : {formatFcfa(inv.conditions.amountPerHead * headCount)}
            </Text>
          ) : null}
          <Button title="Rejoindre le groupe" onPress={onAccept} loading={accept.isPending} style={{ marginTop: spacing.md }} />
          <Button title="Refuser l’invitation" variant="ghost" onPress={onDecline} loading={declining} style={{ marginTop: spacing.xs }} />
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
