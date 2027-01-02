import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Text, TextInput } from './AppText';

/** New contact: a name and the person's Streamy phone number. */
export function AddContact({ visible, onClose, onSave }: { visible: boolean; onClose: () => void; onSave: (name: string, phone: string) => Promise<string | null> }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (visible) { setName(''); setPhone(''); setError(''); } }, [visible]);
  const save = async () => {
    if (busy || !phone.trim()) { if (!phone.trim()) setError('Type their phone number.'); return; }
    setBusy(true); setError('');
    const problem = await onSave(name, phone);
    setBusy(false);
    if (problem) setError(problem); else onClose();
  };
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
      <View style={styles.card}>
        <Text allowFontScaling={false} style={styles.title}>New contact</Text>
        <Text allowFontScaling={false} style={styles.hint}>Type the number they use on Streamy.</Text>
        <View style={styles.field}><Feather name="user" size={18} color="#97989F" /><TextInput allowFontScaling={false} autoFocus value={name} onChangeText={setName} placeholder="Name" placeholderTextColor="#97989F" autoCapitalize="words" maxLength={80} style={styles.input} /></View>
        <View style={styles.field}><Feather name="phone" size={18} color="#97989F" /><TextInput allowFontScaling={false} value={phone} onChangeText={setPhone} placeholder="Phone, e.g. 0772 123456" placeholderTextColor="#97989F" keyboardType="phone-pad" maxLength={20} onSubmitEditing={() => void save()} style={styles.input} /></View>
        {!!error && <Text allowFontScaling={false} style={styles.error}>{error}</Text>}
        <View style={styles.actions}>
          <Pressable onPress={onClose} hitSlop={8}><Text allowFontScaling={false} style={styles.cancel}>Cancel</Text></Pressable>
          <Pressable onPress={() => void save()} hitSlop={8} disabled={busy}>{busy ? <ActivityIndicator color="#FB2C5F" /> : <Text allowFontScaling={false} style={styles.ok}>Save and chat</Text>}</Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#17181B', borderRadius: 18, padding: 20, gap: 12 },
  title: { color: '#F8F8F8', fontSize: 18, fontWeight: '800' },
  hint: { color: '#97989F', fontSize: 13, marginTop: -6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 2, borderBottomColor: '#FB2C5F' },
  input: { flex: 1, color: '#F8F8F8', paddingVertical: 8, fontSize: 16 },
  error: { color: '#FF6B8A', fontSize: 13 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 26, marginTop: 6 },
  cancel: { color: '#97989F', fontWeight: '700', fontSize: 15 },
  ok: { color: '#FB2C5F', fontWeight: '800', fontSize: 15 },
});
