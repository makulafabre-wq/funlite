import { Image, StyleSheet, Text, View } from 'react-native';

export function BrandLogo({ size = 'medium' }: { size?: 'small' | 'medium' }) {
  const dimension = size === 'small' ? 26 : 38;
  return (
    <View style={styles.row}>
      <Image source={require('../assets/icon.png')} style={{ width: dimension, height: dimension, borderRadius: size === 'small' ? 7 : 10 }} />
      <Text style={[styles.name, size === 'small' && styles.smallName]}>Funtok</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { color: '#fff', fontSize: 20, fontWeight: '900', letterSpacing: -0.5 },
  smallName: { fontSize: 17 },
});
