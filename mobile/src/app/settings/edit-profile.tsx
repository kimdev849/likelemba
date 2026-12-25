import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, TextField } from '@/components/ui';
import { useUpdateProfile } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';

export default function EditProfileScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const update = useUpdateProfile();
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setError('Le prénom et le nom sont obligatoires.');
      return;
    }
    try {
      await update.mutateAsync({ firstName: firstName.trim(), lastName: lastName.trim() });
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen
      header={<Header title="Modifier mon profil" back />}
      footer={
        <Button
          title="Enregistrer"
          onPress={submit}
          loading={update.isPending}
          disabled={!firstName.trim() || !lastName.trim()}
        />
      }
    >
      <ErrorBanner message={error} />
      <Card>
        <TextField label="Prénom" value={firstName} onChangeText={setFirstName} autoCapitalize="words" maxLength={60} />
        <TextField label="Nom" value={lastName} onChangeText={setLastName} autoCapitalize="words" maxLength={60} />
        <TextField
          label="Téléphone"
          value={user?.phone ?? ''}
          editable={false}
          hint="Utilise « Changer de numéro » dans Profil pour modifier ton numéro."
        />
      </Card>
    </Screen>
  );
}
