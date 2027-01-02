import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { Text } from './AppText';

const fmt = (s: number) => { const t = Math.max(0, Math.floor(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

/**
 * Progress line you can move: touch or drag it to jump to any part of the video.
 * While you drag, the line gets thicker, shows a dot and the time, and the video waits for you.
 */
export function SeekBar({ player, progress, style }: { player: VideoPlayer | null; progress: Animated.Value; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions();
  const [drag, setDrag] = useState<number | null>(null);
  const dragAnim = useRef(new Animated.Value(0)).current;
  const wasPlaying = useRef(false);
  const live = useRef({ player, width });
  live.current = { player, width };
  const ratioAt = (x: number) => Math.min(1, Math.max(0, x / Math.max(1, live.current.width)));
  const durationOf = () => { try { return live.current.player?.duration || 0; } catch { return 0; } };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !!live.current.player,
    onMoveShouldSetPanResponder: () => !!live.current.player,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const p = live.current.player;
      try { wasPlaying.current = !!p?.playing; p?.pause(); } catch { /* player closed */ }
      const r = ratioAt(e.nativeEvent.pageX); dragAnim.setValue(r); setDrag(r);
    },
    onPanResponderMove: (e) => { const r = ratioAt(e.nativeEvent.pageX); dragAnim.setValue(r); setDrag(r); },
    onPanResponderRelease: (e) => finish(ratioAt(e.nativeEvent.pageX)),
    onPanResponderTerminate: (e) => finish(ratioAt(e.nativeEvent.pageX)),
  }), []);

  function finish(r: number) {
    const p = live.current.player;
    const d = durationOf();
    try {
      if (p && d > 0) { p.currentTime = r * d; progress.setValue(r); }
      if (wasPlaying.current) p?.play();
    } catch { /* player closed */ }
    setDrag(null);
  }

  const shown = drag === null ? progress : dragAnim;
  const fill = shown.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  const d = durationOf();
  return <View {...pan.panHandlers} style={[styles.touch, style]} accessibilityRole="adjustable" accessibilityLabel="Video progress. Drag to move through the video">
    {drag !== null && d > 0 && <View pointerEvents="none" style={styles.timeWrap}><Text allowFontScaling={false} style={styles.time}>{fmt(drag * d)} <Text allowFontScaling={false} style={styles.total}>/ {fmt(d)}</Text></Text></View>}
    <View pointerEvents="none" style={[styles.track, drag !== null && styles.trackOn]}>
      <Animated.View style={[styles.fill, drag !== null && styles.fillOn, { width: fill }]} />
    </View>
    {drag !== null && <Animated.View pointerEvents="none" style={[styles.dot, { left: fill }]} />}
  </View>;
}

const styles = StyleSheet.create({
  // A tall invisible strip so the thin line is easy to catch with a finger.
  touch: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 20, justifyContent: 'flex-end' },
  track: { height: 3, backgroundColor: 'rgba(255,255,255,0.18)' },
  trackOn: { height: 6, borderRadius: 3 },
  fill: { height: 3, backgroundColor: '#FB2C5F', borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  fillOn: { height: 6 },
  dot: { position: 'absolute', bottom: -4, width: 14, height: 14, marginLeft: -7, borderRadius: 7, backgroundColor: '#fff', borderWidth: 3, borderColor: '#FB2C5F' },
  timeWrap: { position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center' },
  time: { color: '#fff', fontSize: 26, fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
  total: { color: 'rgba(255,255,255,0.7)', fontSize: 18, fontWeight: '600' },
});
