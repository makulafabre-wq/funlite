import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Svg, { Path } from 'react-native-svg';

export function BrandLogo({ size = 'medium' }: { size?: 'small' | 'medium' }) {
  const dimension = size === 'small' ? 28 : 36;
  return (
    <View style={styles.row}>
      <View style={{ width: dimension, height: dimension }}>
        <LinearGradient colors={['#9b3cff', '#FB2C5F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.mark, { borderRadius: size === 'small' ? 9 : 12 }]}>
          <Svg width={dimension * 0.56} height={dimension * 0.56} viewBox="0 0 24 24">
            <Path d="M12 1.5 14.7 9.3 22.5 12 14.7 14.7 12 22.5 9.3 14.7 1.5 12 9.3 9.3Z" fill="#fff" />
          </Svg>
        </LinearGradient>
        <View style={styles.diamond} />
      </View>
      <Text allowFontScaling={false} style={[styles.name, size === 'small' && styles.smallName]}>Funtok</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mark: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  diamond: { position: 'absolute', width: 8, height: 8, left: 5, bottom: -3, backgroundColor: '#a65cff', transform: [{ rotate: '45deg' }] },
  name: { fontFamily: 'display', color: '#fff', fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  smallName: { fontSize: 17 },
});
