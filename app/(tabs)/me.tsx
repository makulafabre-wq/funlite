import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProfileView } from '../../components/ProfileView';
import { useSession } from '../../lib/session';

const PINK = '#FB2C5F';

export default function MyProfileTab() {
  const { userId, ready } = useSession();
  if (!ready) return <View style={styles.page}><ActivityIndicator color={PINK} style={{ flex: 1 }} /></View>;
  if (userId) return <ProfileView key={userId} id={userId} asTab />;
  return <SafeAreaView style={styles.page} edges={['top']}>
    <View style={styles.center}>
      <View style={styles.icon}><Feather name="user" size={30} color="#F8F8F8" /></View>
      <Text allowFontScaling={false} style={styles.title}>Your Streamy profile</Text>
      <Text allowFontScaling={false} style={styles.subtitle}>Sign in to post videos, follow creators and chat.</Text>
      <Pressable onPress={() => router.push('/auth')} style={styles.button}><Text allowFontScaling={false} style={styles.buttonText}>Sign in</Text></Pressable>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  icon: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#1A1B1E', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  title: { color: '#F8F8F8', fontSize: 20, fontWeight: '800' },
  subtitle: { color: '#97989F', fontSize: 14, textAlign: 'center' },
  button: { marginTop: 10, backgroundColor: PINK, borderRadius: 12, paddingHorizontal: 32, paddingVertical: 13 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
