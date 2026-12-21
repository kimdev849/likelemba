import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { notificationsApi } from './api';

/**
 * Push notification registration (Expo push tokens). Fails silently: the app
 * works without push (in-app notifications remain available).
 */
export async function registerForPushNotifications(): Promise<void> {
  try {
    if (Platform.OS === 'web') return;

    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const requested = await Notifications.requestPermissionsAsync();
      status = requested.status;
    }
    if (status !== 'granted') return;

    const token = await Notifications.getExpoPushTokenAsync();
    await notificationsApi.registerDevice(token.data, Platform.OS === 'ios' ? 'ios' : 'android');
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'LIKELEMBA+',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
  } catch {
    // Push is optional in the MVP.
  }
}
