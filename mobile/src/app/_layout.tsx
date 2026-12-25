import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initAuthBridge, useAuth } from '@/store/auth';
import { initNetworkMonitor } from '@/store/network';
import { registerForPushNotifications } from '@/services/push';
import { queryClient } from '@/services/query-client';
import { prefetchMainTabs } from '@/services/queries';
import { ToastHost } from '@/components/ui';
import { useI18n } from '@/i18n';

import { colors } from '@/theme';

initAuthBridge();

function AuthBootstrap() {
  const status = useAuth((s) => s.status);
  const hydrate = useAuth((s) => s.hydrate);

  useEffect(() => {
    const stopNetwork = initNetworkMonitor();
    void useI18n.getState().hydrate();
    void hydrate();
    return stopNetwork;
  }, [hydrate]);

  useEffect(() => {
    if (status === 'authenticated') {
      // Warm the three data tabs right after login so opening them is instant.
      void prefetchMainTabs();
      void registerForPushNotifications();
    } else if (status === 'anonymous') {
      // Never keep one account's cached data after sign-out.
      queryClient.clear();
    }
  }, [status]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthBootstrap />
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.background },
            animation: 'slide_from_right',
          }}
        />
        <ToastHost />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
