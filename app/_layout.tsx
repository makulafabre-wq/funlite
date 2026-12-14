import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LaunchSplash } from '../components/LaunchSplash';

export default function RootLayout() {
  return <SafeAreaProvider><StatusBar style="light" backgroundColor="#000000" translucent={false} hidden={false} /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' } }} /><LaunchSplash /></SafeAreaProvider>;
}
