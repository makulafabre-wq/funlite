import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/** Thin line along the bottom of a video showing how much has played. */
export function ProgressLine({ progress, style }: { progress: Animated.Value; style?: StyleProp<ViewStyle> }) {
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  return <View pointerEvents="none" style={[styles.track, style]}>
    <Animated.View style={[styles.fill, { width }]} />
  </View>;
}

const styles = StyleSheet.create({
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.18)' },
  fill: { height: 3, backgroundColor: '#FB2C5F', borderTopRightRadius: 2, borderBottomRightRadius: 2 },
});
