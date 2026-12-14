import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Destination = 'fun' | 'market' | 'chat' | 'profile';

/** Height of the bar above the phone's own navigation buttons. */
export const BOTTOM_NAV_HEIGHT = 56;

const FG = '#F8F8F8';
const MUTED = '#97989F';
const PRIMARY = '#FB2C5F';

function Item({ icon, label, selected, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; selected: boolean; onPress: () => void }) {
  return <Pressable style={styles.item} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}>
    <Feather name={icon} size={23} color={selected ? FG : MUTED} />
    <Text allowFontScaling={false} style={[styles.label, selected && styles.active]}>{label}</Text>
  </Pressable>;
}

export function BottomNav({ active, userId }: { active: Destination; userId?: string }) {
  const goToProfile = () => {
    if (userId) router.push({ pathname: '/profile/[id]', params: { id: userId } });
    else router.push('/auth');
  };

  return (
    <View style={styles.bar}>
      <Item icon="film" label="Fun" selected={active === 'fun'} onPress={() => router.replace('/')} />
      <Item icon="shopping-bag" label="Market" selected={active === 'market'} onPress={() => router.replace('/market')} />
      <Pressable style={styles.createWrap} onPress={() => router.push('/upload')} accessibilityRole="button" accessibilityLabel="Create video">
        <View style={styles.create}><Feather name="plus" size={24} color="#fff" /></View>
      </Pressable>
      <Item icon="message-circle" label="Chat" selected={active === 'chat'} onPress={() => router.replace('/chat')} />
      <Item icon="user" label={userId ? 'Profile' : 'Sign in'} selected={active === 'profile'} onPress={goToProfile} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { height: BOTTOM_NAV_HEIGHT, flexDirection: 'row', alignItems: 'center', backgroundColor: '#000000', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.10)' },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { color: MUTED, fontSize: 10, fontWeight: '500', includeFontPadding: false },
  active: { color: FG },
  createWrap: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center' },
  create: { width: 48, height: 34, borderRadius: 8, backgroundColor: PRIMARY, alignItems: 'center', justifyContent: 'center', shadowColor: PRIMARY, shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
});
