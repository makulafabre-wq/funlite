import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Text } from './AppText';

/**
 * Streamy's Fluid Comet Ribbon (same as the web app): a pink-to-purple ribbon that spins
 * once a second with a soft glow. Drawn as SVG so it looks the same on every Android.
 */
export function CometLoader({ size = 48, label }: { size?: number; label?: string }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const ring = (width: number, opacity: number) => <Circle cx={24} cy={24} r={18} fill="none" stroke="url(#comet)" strokeWidth={width} strokeOpacity={opacity} strokeLinecap="round" strokeDasharray="75 125" />;
  return <View style={styles.wrap} accessibilityRole="progressbar" accessibilityLabel={label ?? 'Loading'}>
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Defs>
          <LinearGradient id="comet" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.25" stopColor="#FB2C5F" stopOpacity={0.95} />
            <Stop offset="0.6" stopColor="#A37AFF" stopOpacity={0.7} />
            <Stop offset="1" stopColor="#A37AFF" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {/* Glow at 60%: two soft, wide copies of the ribbon behind the sharp one. */}
        {ring(10, 0.12)}
        {ring(6.5, 0.24)}
        {ring(3.2, 1)}
      </Svg>
    </Animated.View>
    {!!label && <Text allowFontScaling={false} style={styles.label}>{label}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  label: { color: '#97989F', fontSize: 13, fontFamily: 'body' },
});
