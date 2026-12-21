import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { StatusBar } from 'expo-status-bar';
import * as NavigationBar from 'expo-navigation-bar';
import { Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';

export function LaunchSplash() {
  const [visible, setVisible] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.94)).current;
  const rotation = useRef(new Animated.Value(0)).current;

  // No time bar or navigation buttons while the splash shows; bring them back when it ends.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (visible) {
      void NavigationBar.setBehaviorAsync('overlay-swipe').catch(() => undefined);
      void NavigationBar.setVisibilityAsync('hidden').catch(() => undefined);
    } else {
      void NavigationBar.setVisibilityAsync('visible').catch(() => undefined);
    }
  }, [visible]);

  useEffect(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 14, stiffness: 120 }).start();
    const spin = Animated.loop(Animated.timing(rotation, { toValue: 1, duration: 950, useNativeDriver: true }));
    spin.start();
    const timeout = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 320, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setVisible(false);
      });
    }, 2200);
    return () => {
      clearTimeout(timeout);
      spin.stop();
    };
  }, [opacity, rotation, scale]);

  if (!visible) return null;

  const rotate = rotation.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <>
    <StatusBar hidden />
    <Animated.View pointerEvents="none" style={[styles.screen, { opacity }]}>
      <View style={styles.decorLeft} />
      <View style={[styles.decorRight, { transform: [{ rotate: '-12deg' }] }]} />
      <Animated.View style={[styles.brand, { transform: [{ scale }] }]}>
        <View style={styles.brandRow}>
          <LinearGradient colors={['#fe3b9a', '#853cff']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.logo}>
            <Svg width={46} height={46} viewBox="0 0 24 24">
              <Path d="M12 1.5 14.7 9.3 22.5 12 14.7 14.7 12 22.5 9.3 14.7 1.5 12 9.3 9.3Z" fill="#fff" />
            </Svg>
          </LinearGradient>
          <Text allowFontScaling={false} style={styles.wordmark}>Funtok</Text>
        </View>
        <Text allowFontScaling={false} style={styles.tagline}>Shorts · Fun · Chat</Text>
      </Animated.View>
      <View style={styles.loading}>
        <Animated.View style={[styles.spinner, { transform: [{ rotate }] }]} />
      </View>
      <View style={styles.footer}>
        <Text allowFontScaling={false} style={styles.footerTitle}>From P&F company</Text>
        <Text allowFontScaling={false} style={styles.footerTagline}>Explore. Share. Connect.</Text>
        <Text allowFontScaling={false} style={styles.footerVersion}>v2.0</Text>
      </View>
    </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFillObject, zIndex: 100, backgroundColor: '#090a1d', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  decorLeft: { position: 'absolute', width: 360, height: 360, left: -230, bottom: 150, borderRadius: 180, borderWidth: 2, borderColor: 'rgba(157,72,189,0.12)' },
  decorRight: { position: 'absolute', width: 520, height: 520, right: -350, bottom: 500, borderRadius: 260, borderWidth: 2, borderColor: 'rgba(157,72,189,0.14)' },
  brand: { alignItems: 'center', marginTop: -80 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  logo: { width: 86, height: 86, borderRadius: 24, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }] },
  wordmark: { fontFamily: 'display', color: '#fff', fontSize: 54, fontWeight: '900', letterSpacing: -2 },
  tagline: { color: '#aaa9bb', fontSize: 25, fontWeight: '500', marginTop: 24, letterSpacing: 0.2 },
  loading: { position: 'absolute', bottom: 154, alignItems: 'center', justifyContent: 'center' },
  spinner: { width: 58, height: 58, borderRadius: 29, borderWidth: 6, borderTopColor: '#fe5b9e', borderRightColor: '#a84ad8', borderBottomColor: '#5f2f76', borderLeftColor: '#352149' },
  footer: { position: 'absolute', bottom: 34, alignItems: 'center' },
  footerTitle: { color: '#aaa5bb', fontSize: 16, fontWeight: '700' },
  footerTagline: { color: '#76728b', fontSize: 14, marginTop: 4 },
  footerVersion: { color: '#686578', fontSize: 13, marginTop: 8 },
});
