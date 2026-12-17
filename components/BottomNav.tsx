import { Feather } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the bar above the phone's own navigation buttons. */
export const BOTTOM_NAV_HEIGHT = 56;

const FG = '#F8F8F8';
const MUTED = '#97989F';
const PRIMARY = '#FB2C5F';

const ITEMS: Record<string, { icon: keyof typeof Feather.glyphMap; label: string }> = {
  index: { icon: 'film', label: 'Fun' },
  market: { icon: 'shopping-bag', label: 'Market' },
  chat: { icon: 'message-circle', label: 'Chat' },
  me: { icon: 'user', label: 'Profile' },
};

function Item({ icon, label, selected, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; selected: boolean; onPress: () => void }) {
  return <Pressable style={styles.item} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected }} android_ripple={{ color: 'rgba(255,255,255,0.08)', borderless: true }}>
    <Feather name={icon} size={23} color={selected ? FG : MUTED} />
    <Text allowFontScaling={false} style={[styles.label, selected && styles.active]}>{label}</Text>
  </Pressable>;
}

/**
 * Funtok's bottom bar. It switches tabs in place (no new page, no zoom
 * animation) and leaves room for the phone's own navigation buttons.
 */
export function FuntokTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const focused = state.routes[state.index];
  const focusedStyle = StyleSheet.flatten(descriptors[focused.key]?.options.tabBarStyle) as { display?: string } | undefined;
  if (focusedStyle?.display === 'none') return null;

  const go = (name: string, key: string) => {
    const event = navigation.emit({ type: 'tabPress', target: key, canPreventDefault: true });
    if (focused.key !== key && !event.defaultPrevented) navigation.navigate(name);
  };
  const tab = (name: string) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return null;
    const item = ITEMS[name];
    return <Item key={route.key} icon={item.icon} label={item.label} selected={focused.key === route.key} onPress={() => go(name, route.key)} />;
  };

  return (
    <View style={[styles.bar, { height: BOTTOM_NAV_HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
      {tab('index')}
      {tab('market')}
      <Pressable style={styles.createWrap} onPress={() => router.push('/upload')} accessibilityRole="button" accessibilityLabel="Create video">
        <View style={styles.create}><Feather name="plus" size={24} color="#fff" /></View>
      </Pressable>
      {tab('chat')}
      {tab('me')}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#000000', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.10)' },
  item: { flex: 1, height: BOTTOM_NAV_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { color: MUTED, fontSize: 10, fontWeight: '500', includeFontPadding: false },
  active: { color: FG },
  createWrap: { flex: 1, height: BOTTOM_NAV_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  create: { width: 48, height: 34, borderRadius: 8, backgroundColor: PRIMARY, alignItems: 'center', justifyContent: 'center', shadowColor: PRIMARY, shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
});
