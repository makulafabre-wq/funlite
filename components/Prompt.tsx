import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './AppText';

/** A small text box dialog (Android has no built-in one). */
export function Prompt({ visible, title, initial = '', placeholder, onSubmit, onClose, keyboardType }: { visible: boolean; title: string; initial?: string; placeholder?: string; keyboardType?: 'default' | 'phone-pad'; onSubmit: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  useEffect(() => { if (visible) setText(initial); }, [visible, initial]);
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
      <View style={styles.card}>
        <Text allowFontScaling={false} style={styles.title}>{title}</Text>
        <TextInput allowFontScaling={false} autoFocus value={text} onChangeText={setText} placeholder={placeholder} placeholderTextColor="#97989F" keyboardType={keyboardType} style={styles.input} onSubmitEditing={() => { onSubmit(text.trim()); onClose(); }} />
        <View style={styles.actions}>
          <Pressable onPress={onClose} hitSlop={8}><Text allowFontScaling={false} style={styles.cancel}>Cancel</Text></Pressable>
          <Pressable onPress={() => { onSubmit(text.trim()); onClose(); }} hitSlop={8}><Text allowFontScaling={false} style={styles.ok}>Save</Text></Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 28 },
  card: { backgroundColor: '#17181B', borderRadius: 18, padding: 20, gap: 14 },
  title: { color: '#F8F8F8', fontSize: 17, fontWeight: '800' },
  input: { color: '#F8F8F8', borderBottomWidth: 2, borderBottomColor: '#FB2C5F', paddingVertical: 8, fontSize: 16 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 26, marginTop: 4 },
  cancel: { color: '#97989F', fontWeight: '700', fontSize: 15 },
  ok: { color: '#FB2C5F', fontWeight: '800', fontSize: 15 },
});
