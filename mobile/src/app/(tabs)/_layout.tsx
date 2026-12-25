import React from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { LoadingState } from '@/components/ui';
import { TabBar } from '@/components/tab-bar';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors } from '@/theme';

export default function TabsLayout() {
  const status = useAuth((s) => s.status);
  const t = useT();

  if (status === 'loading') {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <LoadingState label={t('loading')} />
      </View>
    );
  }
  // Not signed in (or just signed out): go back to the login screen.
  if (status !== 'authenticated') return <Redirect href="/(auth)/phone" />;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        // Keep all four sections mounted: no remount, no white flash.
        lazy: false,
        sceneStyle: { backgroundColor: colors.background },
        // Short cross-fade keeps the switch smooth without slowing it down.
        animation: 'fade',
        transitionSpec: { animation: 'timing', config: { duration: 140 } },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t('tabHome') }} />
      <Tabs.Screen name="groups" options={{ title: t('tabGroups') }} />
      <Tabs.Screen name="payments" options={{ title: t('tabPayments') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabProfile') }} />
    </Tabs>
  );
}
