import React from 'react';
import { Redirect } from 'expo-router';
import { Image, View } from 'react-native';
import { LoadingState } from '@/components/ui';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';

export default function Index() {
  const t = useT();
  const status = useAuth((s) => s.status);
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Image
          source={require('../../assets/splash-icon.png')}
          style={{ width: 88, height: 88, marginBottom: 12 }}
          resizeMode="contain"
          accessibilityLabel="LIKELEMBA+"
        />
        <LoadingState label={t('loading')} />
      </View>
    );
  }
  return <Redirect href={status === 'authenticated' ? '/(tabs)/home' : '/(auth)/phone'} />;
}
