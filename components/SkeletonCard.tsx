import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

/** Grey placeholder card shown while the feed loads, the same size as a real card. */
export function SkeletonCard({ height }: { height: number }) {
  const pulse = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return <Animated.View style={[styles.card, { height, opacity: pulse }]}>
    <View style={styles.media} />
    <View style={styles.body}>
      <View style={styles.row}><View style={styles.avatar} /><View style={{ gap: 6 }}><View style={[styles.line, { width: 120 }]} /><View style={[styles.line, { width: 70, height: 8 }]} /></View></View>
      <View style={[styles.line, { width: '85%' }]} />
      <View style={[styles.line, { width: '55%' }]} />
      <View style={styles.row}>{[0, 1, 2, 3].map((i) => <View key={i} style={styles.pill} />)}</View>
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#0D0D0F', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', overflow: 'hidden' },
  media: { flex: 1, backgroundColor: '#1A1B1E' },
  body: { padding: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1A1B1E' },
  line: { height: 11, borderRadius: 6, backgroundColor: '#1A1B1E' },
  pill: { width: 58, height: 24, borderRadius: 8, backgroundColor: '#1A1B1E' },
});
