import React from 'react';
import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { LoadingState } from '@/components/ui';
import { useAuth } from '@/store/auth';

export default function Index() {
  const status = useAuth((s) => s.status);
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingState label="Préparation de ton espace…" />
      </View>
    );
  }
  return <Redirect href={status === 'authenticated' ? '/(tabs)/home' : '/(auth)/phone'} />;
}
