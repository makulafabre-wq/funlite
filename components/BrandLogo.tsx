import { Image, StyleSheet, View } from 'react-native';
import { Text } from './AppText';

const MARK = require('../assets/brand-mark.png');
const info = Image.resolveAssetSource(MARK);
const RATIO = info?.width && info?.height ? info.width / info.height : 1.6;

/** Streamy logo: the ST mark with the Streamy name next to it. */
export function BrandLogo({ size = 'medium' }: { size?: 'small' | 'medium' }) {
  const height = size === 'small' ? 30 : 40;
  return (
    <View style={styles.row}>
      <Image source={MARK} style={{ width: height * RATIO, height }} resizeMode="contain" accessibilityLabel="Streamy" />
      <Text allowFontScaling={false} style={[styles.name, size === 'small' && styles.smallName]}>Streamy</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: 'display', color: '#fff', fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  smallName: { fontSize: 17 },
});
