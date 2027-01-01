import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from './AppText';
import { openFileNatively } from '../lib/media';

/** Full-screen photo inside the app (chat photos, profile pictures). */
export function PhotoViewer({ uri, title, onClose }: { uri: string | null; title?: string; onClose: () => void }) {
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);
  return <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.page}>
      {!!uri && <Image source={{ uri }} style={styles.image} resizeMode="contain" onLoadEnd={() => setLoading(false)} />}
      {loading && <ActivityIndicator color="#FB2C5F" style={StyleSheet.absoluteFill} />}
      <SafeAreaView edges={['top']} style={styles.bar}>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close"><Feather name="x" size={26} color="#F8F8F8" /></Pressable>
        <Text allowFontScaling={false} numberOfLines={1} style={styles.title}>{title ?? ''}</Text>
        <Pressable disabled={!uri || sharing} hitSlop={12} accessibilityLabel="Share photo" onPress={async () => { if (!uri) return; setSharing(true); await openFileNatively(uri, 'streamy-photo.jpg'); setSharing(false); }}>
          {sharing ? <ActivityIndicator color="#F8F8F8" /> : <Feather name="share-2" size={22} color="#F8F8F8" />}
        </Pressable>
      </SafeAreaView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  image: { flex: 1, width: '100%' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingBottom: 10, paddingTop: 8, backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { flex: 1, color: '#F8F8F8', fontSize: 16, fontWeight: '700' },
});
