import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type SheetOption = { label: string; icon: keyof typeof Feather.glyphMap; onPress: () => void; danger?: boolean };

/** A WhatsApp-style bottom sheet of options. */
export function Sheet({ visible, title, options, onClose }: { visible: boolean; title?: string; options: SheetOption[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable style={[styles.card, { paddingBottom: 10 + insets.bottom }]} onPress={() => undefined}>
        <View style={styles.handle} />
        {!!title && <Text allowFontScaling={false} numberOfLines={1} style={styles.title}>{title}</Text>}
        {options.map((o) => <Pressable key={o.label} style={styles.row} android_ripple={{ color: 'rgba(255,255,255,0.06)' }} onPress={() => { onClose(); setTimeout(o.onPress, 60); }}>
          <Feather name={o.icon} size={20} color={o.danger ? '#FF5C7A' : '#F8F8F8'} />
          <Text allowFontScaling={false} style={[styles.label, o.danger && { color: '#FF5C7A' }]}>{o.label}</Text>
        </Pressable>)}
      </Pressable>
    </Pressable>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#141518', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: '#3A3B40', marginBottom: 8 },
  title: { color: '#97989F', fontSize: 13, fontWeight: '700', paddingHorizontal: 20, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 22, paddingVertical: 14 },
  label: { color: '#F8F8F8', fontSize: 15, fontWeight: '600' },
});
