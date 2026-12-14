import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

type Destination = 'fun' | 'market' | 'chat' | 'profile';

export function BottomNav({ active, userId }: { active: Destination; userId?: string }) {
  const goToProfile = () => {
    if (userId) router.push({ pathname: '/profile/[id]', params: { id: userId } });
    else router.push('/auth');
  };

  return (
    <View style={styles.bar}>
      <Pressable style={styles.item} onPress={() => router.replace('/')} accessibilityRole="button">
        <MaterialCommunityIcons name="movie-open-play-outline" size={23} color={active === 'fun' ? '#fff' : '#888'} style={active === 'fun' ? styles.activeIcon : undefined} />
        <Text style={[styles.label, active === 'fun' && styles.active]}>Fun</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={() => router.replace('/market')} accessibilityRole="button">
        <MaterialCommunityIcons name="storefront-outline" size={23} color={active === 'market' ? '#fff' : '#888'} style={active === 'market' ? styles.activeIcon : undefined} />
        <Text style={[styles.label, active === 'market' && styles.active]}>Market</Text>
      </Pressable>
      <Pressable onPress={() => router.push('/upload')} accessibilityRole="button" accessibilityLabel="Create video">
        <LinearGradient colors={['#fe2c55', '#ed1e68']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.create}>
        <MaterialCommunityIcons name="plus" size={28} color="#fff" />
        </LinearGradient>
      </Pressable>
      <Pressable style={styles.item} onPress={() => router.replace('/chat')} accessibilityRole="button">
        <MaterialCommunityIcons name="message-text-outline" size={23} color={active === 'chat' ? '#fff' : '#888'} style={active === 'chat' ? styles.activeIcon : undefined} />
        <Text style={[styles.label, active === 'chat' && styles.active]}>Chat</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={goToProfile} accessibilityRole="button">
        <MaterialCommunityIcons name="account-outline" size={23} color={active === 'profile' ? '#fff' : '#888'} style={active === 'profile' ? styles.activeIcon : undefined} />
        <Text style={[styles.label, active === 'profile' && styles.active]}>{userId ? 'Profile' : 'Sign in'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: '#050505', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)' },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { color: '#888', fontSize: 11, fontWeight: '500', includeFontPadding: false },
  active: { color: '#fff' },
  activeIcon: { textShadowColor: 'rgba(255,255,255,0.7)', textShadowRadius: 7 },
  create: { width: 48, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', shadowColor: '#fe2c55', shadowOpacity: 1, shadowRadius: 18, elevation: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
});
