import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/AppText';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandLogo } from '../components/BrandLogo';
import { supabase } from '../lib/supabase';
import { friendlyAuthError } from '../lib/auth-links';

export default function NewPasswordScreen() {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!supabase || busy) return;
    if (password.length < 6) { Alert.alert('Password too short', 'Use at least 6 characters.'); return; }
    if (password !== again) { Alert.alert('Passwords don’t match', 'Type the same password twice.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { Alert.alert('Password not changed', friendlyAuthError(error)); return; }
    Alert.alert('Password changed', 'You can use your new password next time you sign in.');
    router.replace('/');
  };
  return <SafeAreaView style={styles.page}>
    <View style={styles.content}>
      <BrandLogo />
      <Text allowFontScaling={false} style={styles.heading}>Set a new password</Text>
      <TextInput allowFontScaling={false} value={password} onChangeText={setPassword} placeholder="New password" placeholderTextColor="#97989F" secureTextEntry autoComplete="new-password" style={styles.input} />
      <TextInput allowFontScaling={false} value={again} onChangeText={setAgain} placeholder="Type it again" placeholderTextColor="#97989F" secureTextEntry autoComplete="new-password" onSubmitEditing={() => void save()} style={styles.input} />
      <Pressable disabled={busy} onPress={() => void save()} style={[styles.button, busy && { opacity: 0.7 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text allowFontScaling={false} style={styles.buttonText}>Save password</Text>}</Pressable>
      <Pressable onPress={() => router.replace('/')}><Text allowFontScaling={false} style={styles.skip}>Not now</Text></Pressable>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000', padding: 20 },
  content: { flex: 1, justifyContent: 'center', gap: 12 },
  heading: { fontFamily: 'display', color: '#fff', fontSize: 24, fontWeight: '900', textAlign: 'center', marginVertical: 12 },
  input: { color: '#fff', backgroundColor: 'rgba(32,32,32,0.94)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 15, minHeight: 50 },
  button: { backgroundColor: '#FB2C5F', borderRadius: 12, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  skip: { color: '#97989F', textAlign: 'center', marginTop: 8, fontSize: 13 },
});
