import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, EmptyState, ErrorBanner, ErrorState, LoadingState, SectionTitle, TextField } from '@/components/ui';
import { useAnnouncements, useCreateAnnouncement, useGroup } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDateTime, initiatorName } from '@/utils/format';
import { useT } from '@/i18n';

export default function AnnouncementsScreen() {
  const t = useT();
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
      setError(t('annErr'));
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
      <Screen scroll={false} header={<Header title={t('annTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (announcements.isError && !announcements.data) {
    return (
      <Screen scroll={false} header={<Header title={t('annTitle')} back />}>
        <ErrorState message={errorMessage(announcements.error)} onRetry={() => announcements.refetch()} />
      </Screen>
    );
  }
  const list = announcements.data?.announcements ?? [];

  return (
    <Screen header={<Header title={t('annTitle')} subtitle={groupQuery.data?.group.name} back />}>
      <ErrorBanner message={error} />
      {isOwner ? (
        <Card>
          <Text style={styles.cardTitle}>{t('annNew')}</Text>
          <TextField label={t('annTitleLabel')} placeholder={t('annTitlePlaceholder')} value={title} onChangeText={setTitle} maxLength={100} />
          <TextField label={t('annMsgLabel')} placeholder={t('annMsgPlaceholder')} value={content} onChangeText={setContent} multiline maxLength={2000} />
          <Button
            title={t('annPublish')}
            icon="megaphone-outline"
            onPress={submit}
            loading={create.isPending}
            disabled={title.trim().length < 2 || content.trim().length < 2}
          />
        </Card>
      ) : null}
      <SectionTitle>{t('annMessages')}</SectionTitle>
      {list.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="megaphone-outline" title={t('annEmptyTitle')} message={t('annEmptyMsg')} />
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
