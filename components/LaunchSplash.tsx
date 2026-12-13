import { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';

export function LaunchSplash() {
  const [visible, setVisible] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.94)).current;
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 120 }).start();
    const spin = Animated.loop(Animated.timing(rotation, { toValue: 1, duration: 950, useNativeDriver: true }));
    spin.start();
    const timeout = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 320, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setVisible(false);
      });
    }, 1350);
    return () => {
      clearTimeout(timeout);
      spin.stop();
    };
  }, [opacity, rotation, scale]);

  if (!visible) return null;

  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View pointerEvents="none" style={[styles.screen, { opacity }]}>
      <Animated.View style={[styles.brand, { transform: [{ scale }] }]}>
        <Image source={require('../assets/brand-mark.png')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.wordmark}>Funtok</Text>
        <Text style={styles.tagline}>Infinite happiness and save data</Text>
      </Animated.View>
      <View style={styles.loading}>
        <Animated.View style={[styles.spinner, { transform: [{ rotate }] }]} />
        <Text style={styles.loadingText}>Loading your feed</Text>
      </View>
      <Text style={styles.footer}>FUN · CHAT · CREATE</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFillObject, zIndex: 100, backgroundColor: '#080808', alignItems: 'center', justifyContent: 'center' },
  brand: { alignItems: 'center', marginTop: -34 },
  logo: { width: 92, height: 92, borderRadius: 24 },
  wordmark: { color: '#fff', fontSize: 34, fontWeight: '900', letterSpacing: -1.2, marginTop: 16 },
  tagline: { color: '#a9a4b3', fontSize: 13, fontWeight: '500', letterSpacing: 0.25, marginTop: 7 },
  loading: { position: 'absolute', bottom: 86, alignItems: 'center', gap: 12 },
  spinner: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderTopColor: '#fe2c55', borderRightColor: '#a54cff', borderBottomColor: '#342440', borderLeftColor: '#342440' },
  loadingText: { color: '#aaa6b4', fontSize: 12, fontWeight: '600', letterSpacing: 0.25 },
  footer: { position: 'absolute', bottom: 30, color: '#686472', fontSize: 10, fontWeight: '700', letterSpacing: 2 },
});
