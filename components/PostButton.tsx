import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { Text } from './AppText';

const PINK = '#FB2C5F';
const PURPLE = '#A37AFF';
const HEIGHT = 54;

type Props = {
  ready: boolean;          // a video is picked
  busy: boolean;           // compressing or uploading
  progress: number;        // 0..1
  label: string;           // text shown while busy
  canCancel: boolean;
  onPost: () => void;
  onCancel: () => void;
};

/**
 * Streamy's Post button. Idle: a glowing pink-to-purple "Post it" pill.
 * After tapping, the same pill becomes the progress bar, with a glowing comet
 * at the edge of the fill. Drawn with SVG and gradients so it works on old Android too.
 */
export function PostButton({ ready, busy, progress, label, canCancel, onPost, onCancel }: Props) {
  const press = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  const fill = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);

  // Soft breathing glow while the button waits to be tapped, and on the comet while posting.
  useEffect(() => {
    if (!ready) { pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [ready, pulse]);

  // Smoothly slide the fill to the new progress instead of jumping.
  useEffect(() => {
    const target = busy ? Math.max(0.04, Math.min(1, progress)) : 0;
    Animated.timing(fill, { toValue: target, duration: busy ? 300 : 0, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [busy, progress, fill]);

  const glowOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  const cometScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] });

  if (busy) {
    const fillWidth = fill.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
    return <View style={styles.busyRow}>
      <View style={styles.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityRole="progressbar" accessibilityLabel={label}>
        <Animated.View style={[styles.fill, { width: fillWidth }]}>
          <LinearGradient colors={[PINK, PURPLE]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          {/* Comet tail fading in towards the head. */}
          <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.45)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.tail} />
          <Animated.View pointerEvents="none" style={[styles.comet, { opacity: glowOpacity, transform: [{ scale: cometScale }] }]}>
            <Svg width={44} height={44}>
              <Defs><RadialGradient id="head" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={1} />
                <Stop offset="0.25" stopColor="#FFD1DC" stopOpacity={0.9} />
                <Stop offset="1" stopColor={PINK} stopOpacity={0} />
              </RadialGradient></Defs>
              <Ellipse cx={22} cy={22} rx={22} ry={22} fill="url(#head)" />
            </Svg>
          </Animated.View>
        </Animated.View>
        <View pointerEvents="none" style={styles.busyLabelWrap}>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.busyLabel}>{label}</Text>
        </View>
      </View>
      {canCancel && <Pressable onPress={onCancel} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cancel posting">
        <Text allowFontScaling={false} style={styles.cancel}>Cancel</Text>
      </Pressable>}
    </View>;
  }

  return <Pressable
    disabled={!ready}
    onPress={onPost}
    onPressIn={() => Animated.spring(press, { toValue: 0.96, useNativeDriver: true, speed: 40 }).start()}
    onPressOut={() => Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 8 }).start()}
    accessibilityRole="button"
    accessibilityLabel={ready ? 'Post it' : 'Pick a video to post'}
  >
    <Animated.View style={{ transform: [{ scale: press }] }}>
      {ready && <Animated.View pointerEvents="none" style={[styles.glow, { opacity: glowOpacity }]}>
        <Svg width="100%" height={HEIGHT + 36}>
          <Defs><RadialGradient id="postGlow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={PINK} stopOpacity={0.55} />
            <Stop offset="0.6" stopColor={PURPLE} stopOpacity={0.18} />
            <Stop offset="1" stopColor={PURPLE} stopOpacity={0} />
          </RadialGradient></Defs>
          <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill="url(#postGlow)" />
        </Svg>
      </Animated.View>}
      {ready
        ? <LinearGradient colors={[PINK, PURPLE]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.pill}>
            <View style={styles.shine} />
            <Ionicons name="rocket" size={19} color="#fff" />
            <Text allowFontScaling={false} style={styles.text}>Post it</Text>
          </LinearGradient>
        : <View style={[styles.pill, styles.off]}>
            <Ionicons name="rocket-outline" size={19} color="#8A8B92" />
            <Text allowFontScaling={false} style={[styles.text, { color: '#8A8B92' }]}>Pick a video to post</Text>
          </View>}
    </Animated.View>
  </Pressable>;
}

const styles = StyleSheet.create({
  pill: { height: HEIGHT, borderRadius: HEIGHT / 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, overflow: 'hidden' },
  off: { backgroundColor: '#1E1F23', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  shine: { position: 'absolute', top: 0, left: 0, right: 0, height: HEIGHT / 2, backgroundColor: 'rgba(255,255,255,0.10)' },
  text: { color: '#fff', fontWeight: '800', fontSize: 16, letterSpacing: 0.3 },
  glow: { position: 'absolute', left: -14, right: -14, top: -18, height: HEIGHT + 36 },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  track: { flex: 1, height: HEIGHT, borderRadius: HEIGHT / 2, backgroundColor: '#1E1F23', overflow: 'hidden', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: HEIGHT / 2, overflow: 'visible' },
  tail: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 70 },
  comet: { position: 'absolute', right: -22, top: (HEIGHT - 44) / 2, width: 44, height: 44 },
  busyLabelWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  busyLabel: { color: '#fff', fontWeight: '800', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  cancel: { color: '#97989F', fontWeight: '700', fontSize: 14 },
});
