import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, EmptyState, ErrorBanner, ErrorState, LoadingState, SectionTitle, TextField } from '@/components/ui';
import { useAnnouncements, useCreateAnnouncement, useGroup } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDateTime, initiatorName } from '@/utils/format';

export default function AnnouncementsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const announcements = useAnnouncements(groupId);
  const create = useCreateAnnouncement(groupId);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const isOwner = groupQuery.data?.group.role === 'OWNER';

  const submit = async () => {
    setError(null);
    if (title.trim().length < 2 || content.trim().length < 2) {
      setError('Le titre et le message doivent contenir au moins 2 caractères.');
      return;
    }
    try {
      await create.mutateAsync({ title: title.trim(), content: content.trim() });
      setTitle('');
      setContent('');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (announcements.isLoading && !announcements.data) {
    return (
      <Screen scroll={false} header={<Header title="Annonces" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (announcements.isError && !announcements.data) {
    return (
      <Screen scroll={false} header={<Header title="Annonces" back />}>
        <ErrorState message={errorMessage(announcements.error)} onRetry={() => announcements.refetch()} />
      </Screen>
    );
  }
  const list = announcements.data?.announcements ?? [];

  return (
    <Screen header={<Header title="Annonces" subtitle={groupQuery.data?.group.name} back />}>
      <ErrorBanner message={error} />
      {isOwner ? (
        <Card>
          <Text style={styles.cardTitle}>Nouvelle annonce</Text>
          <TextField label="Titre" placeholder="Ex. Réunion du dimanche" value={title} onChangeText={setTitle} maxLength={100} />
          <TextField label="Message" placeholder="Écris ton message aux membres…" value={content} onChangeText={setContent} multiline maxLength={2000} />
          <Button
            title="Publier l’annonce"
            icon="megaphone-outline"
            onPress={submit}
            loading={create.isPending}
            disabled={title.trim().length < 2 || content.trim().length < 2}
          />
        </Card>
      ) : null}
      <SectionTitle>Messages du groupe</SectionTitle>
      {list.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="megaphone-outline" title="Aucune annonce" message="Les annonces du responsable apparaîtront ici." />
        </Card>
      ) : (
        list.map((a) => (
          <Card key={a.id}>
            <Text style={styles.title}>{a.title}</Text>
            <Text style={styles.meta}>
              {initiatorName(a.authorFirstName, a.authorLastName)} — {formatDateTime(a.createdAt)}
            </Text>
            <View style={{ height: spacing.sm }} />
            <Text style={styles.content}>{a.content}</Text>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  title: { ...typography.subheading, color: colors.text },
  meta: { ...typography.small, color: colors.textMuted, marginTop: 2 },
  content: { ...typography.body, color: colors.text },
});
