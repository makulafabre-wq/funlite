import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Destination = 'fun' | 'market' | 'chat' | 'profile';

export function BottomNav({ active, userId }: { active: Destination; userId?: string }) {
  const goToProfile = () => {
    if (userId) router.push({ pathname: '/profile/[id]', params: { id: userId } });
    else router.push('/auth');
  };

  return (
    <View style={styles.bar}>
      <Pressable style={styles.item} onPress={() => router.replace('/')} accessibilityRole="button">
        <MaterialCommunityIcons name="movie-open-play-outline" size={23} color={active === 'fun' ? '#fff' : '#888'} />
        <Text style={[styles.label, active === 'fun' && styles.active]}>Fun</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={() => router.push('/market')} accessibilityRole="button">
        <MaterialCommunityIcons name="storefront-outline" size={23} color={active === 'market' ? '#fff' : '#888'} />
        <Text style={[styles.label, active === 'market' && styles.active]}>Market</Text>
      </Pressable>
      <Pressable style={styles.create} onPress={() => router.push('/upload')} accessibilityRole="button" accessibilityLabel="Create video">
        <MaterialCommunityIcons name="plus" size={28} color="#fff" />
      </Pressable>
      <Pressable style={styles.item} onPress={() => router.push('/chat')} accessibilityRole="button">
        <MaterialCommunityIcons name="message-text-outline" size={23} color={active === 'chat' ? '#fff' : '#888'} />
        <Text style={[styles.label, active === 'chat' && styles.active]}>Chat</Text>
      </Pressable>
      <Pressable style={styles.item} onPress={goToProfile} accessibilityRole="button">
        <MaterialCommunityIcons name="account-outline" size={23} color={active === 'profile' ? '#fff' : '#888'} />
        <Text style={[styles.label, active === 'profile' && styles.active]}>{userId ? 'Profile' : 'Sign in'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: '#080808', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)' },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { color: '#888', fontSize: 10, fontWeight: '500' },
  active: { color: '#fff' },
  create: { width: 48, height: 34, borderRadius: 8, backgroundColor: '#fe2c55', alignItems: 'center', justifyContent: 'center' },
});
