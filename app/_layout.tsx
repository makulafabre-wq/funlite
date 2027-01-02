import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { setVideoCacheSizeAsync } from 'expo-video';
import { LaunchSplash } from '../components/LaunchSplash';
import { SavePill } from '../components/SavePill';
import { NotificationWatcher } from '../lib/notifications';
import '../lib/phone'; // saves the sign-up number and optional photo after the first sign-in

// Room on the phone for about the last 10 videos watched, so they play offline.
void setVideoCacheSizeAsync(400 * 1024 * 1024).catch(() => undefined);

export default function RootLayout() {
  return <SafeAreaProvider>
    <StatusBar style="light" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: 'slide_from_right', animationDuration: 220 }}>
      <Stack.Screen name="(tabs)" options={{ animation: 'none' }} />
      <Stack.Screen name="auth" options={{ animation: 'fade' }} />
      <Stack.Screen name="oauth-callback" options={{ animation: 'none', gestureEnabled: false }} />
      <Stack.Screen name="new-password" options={{ animation: 'fade' }} />
      <Stack.Screen name="upload" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="activity" />
      <Stack.Screen name="video/[id]" options={{ animation: 'fade' }} />
      <Stack.Screen name="sound" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="fire/[id]" options={{ animation: 'fade', gestureEnabled: false }} />
    </Stack>
    <SavePill />
    <NotificationWatcher />
    <LaunchSplash />
  </SafeAreaProvider>;
}
