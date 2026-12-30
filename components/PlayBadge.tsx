import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

/**
 * The sign in the middle of a paused video: a dark glass circle with a pink-to-purple ring
 * and a soft rounded triangle. It pops in when you pause. When you play again a pause sign
 * flashes and fades away.
 */
export function PlayBadge({ paused }: { paused: boolean }) {
  const play = useRef(new Animated.Value(0)).current;
  const pause = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  useEffect(() => {
    if (paused) {
      pause.stopAnimation(); pause.setValue(0);
      play.setValue(0);
      Animated.spring(play, { toValue: 1, friction: 6, tension: 140, useNativeDriver: true }).start();
    } else {
      Animated.timing(play, { toValue: 0, duration: 120, useNativeDriver: true }).start();
      if (first.current) { first.current = false; return; }
      pause.setValue(1);
      Animated.timing(pause, { toValue: 0, duration: 650, delay: 150, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }
    first.current = false;
  }, [paused]);
  const scaleIn = play.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
  const scaleOut = pause.interpolate({ inputRange: [0, 1], outputRange: [1.25, 1] });
  return <View pointerEvents="none" style={styles.center}>
    <Animated.View style={[styles.wrap, { opacity: play, transform: [{ scale: scaleIn }] }]}>
      <Badge kind="play" />
    </Animated.View>
    <Animated.View style={[styles.wrap, StyleSheet.absoluteFill, styles.centerSelf, { opacity: pause, transform: [{ scale: scaleOut }] }]}>
      <Badge kind="pause" />
    </Animated.View>
  </View>;
}

function Badge({ kind }: { kind: 'play' | 'pause' }) {
  return <Svg width={84} height={84} viewBox="0 0 84 84">
    <Defs>
      <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#FB2C5F" />
        <Stop offset="1" stopColor="#A37AFF" />
      </LinearGradient>
    </Defs>
    <Circle cx={42} cy={42} r={40} fill="url(#ring)" opacity={0.28} />
    <Circle cx={42} cy={42} r={36} fill="rgba(8,8,12,0.55)" stroke="url(#ring)" strokeWidth={2.5} />
    {kind === 'play'
      ? <Path d="M35 28.5c0-2.3 2.5-3.7 4.5-2.5l17.6 10.9c1.9 1.2 1.9 3.9 0 5.1L39.5 53c-2 1.2-4.5-.2-4.5-2.5V28.5z" fill="#FFFFFF" />
      : <>
          <Rect x={31} y={28} width={7.5} height={28} rx={3} fill="#FFFFFF" />
          <Rect x={45.5} y={28} width={7.5} height={28} rx={3} fill="#FFFFFF" />
        </>}
  </Svg>;
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  centerSelf: { alignItems: 'center', justifyContent: 'center' },
  wrap: { width: 84, height: 84, shadowColor: '#FB2C5F', shadowOpacity: 0.5, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } },
});
