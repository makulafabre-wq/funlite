import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from './AppText';
import { cancelSave, onSaveProgress } from '../lib/download';

/** Floating "Saving video… 45%" pill while a video downloads to the phone, with a Cancel ×. */
export function SavePill() {
  const insets = useSafeAreaInsets();
  const [p, setP] = useState<number | null>(null);
  const fill = useRef(new Animated.Value(0)).current;
  useEffect(() => onSaveProgress(setP), []);
  useEffect(() => { Animated.timing(fill, { toValue: p && p > 0 ? p : 0, duration: 200, useNativeDriver: false }).start(); }, [p]);
  if (p === null) return null;
  const pct = p > 0 ? Math.round(p * 100) : 0;
  const width = fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  return <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 56 }]}>
    <View style={styles.pill}>
      <Feather name="download" size={15} color="#F8F8F8" />
      <View style={{ flex: 1, gap: 6 }}>
        <Text allowFontScaling={false} style={styles.text}>{p >= 1 ? 'Saving to your gallery…' : `Saving video… ${pct}%`}</Text>
        <View style={styles.track}><Animated.View style={[styles.fillBox, { width }]}><LinearGradient colors={['#FB2C5F', '#A37AFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} /></Animated.View></View>
      </View>
      {p < 1 && <Pressable onPress={cancelSave} hitSlop={10} accessibilityLabel="Stop saving"><Feather name="x" size={17} color="#97989F" /></Pressable>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50, elevation: 50 },
  pill: { width: 250, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: 'rgba(20,20,23,0.96)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  text: { color: '#F8F8F8', fontSize: 13, fontWeight: '700' },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' },
  fillBox: { height: 4, borderRadius: 2, overflow: 'hidden' },
});
