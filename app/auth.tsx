import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

const pink = '#fe2c55';
export default function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const submit = async () => {
    if (!supabase) { Alert.alert('Backend not configured', 'Add the Supabase URL and anon key to your .env file.'); return; }
    const result = creating ? await supabase.auth.signUp({ email: email.trim(), password }) : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (result.error) Alert.alert(creating ? 'Could not create account' : 'Sign in failed', result.error.message);
    else if (creating && !result.data.session) Alert.alert('Check your email', 'Confirm your email to finish creating your account.');
    else router.replace('/');
  };
  return <SafeAreaView style={styles.page}><Pressable onPress={() => router.back()}><Text style={styles.back}>‹</Text></Pressable><View style={styles.content}><Text style={styles.brand}>funtok</Text><Text style={styles.title}>{creating ? 'Join the fun' : 'Welcome back'}</Text><Text style={styles.helper}>Sign in to like videos, chat and share your moments.</Text><TextInput value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor="#888" autoCapitalize="none" keyboardType="email-address" style={styles.input} /><TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#888" secureTextEntry style={styles.input} /><Pressable onPress={() => void submit()} style={styles.button}><Text style={styles.buttonText}>{creating ? 'Create account' : 'Sign in'}</Text></Pressable><Pressable onPress={() => setCreating((v) => !v)}><Text style={styles.toggle}>{creating ? 'Already have an account? Sign in' : 'New to Funtok? Create an account'}</Text></Pressable></View></SafeAreaView>;
}
const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#080808', padding: 20 }, back: { color: '#fff', fontSize: 38 }, content: { flex: 1, justifyContent: 'center', paddingBottom: 50 }, brand: { color: pink, fontWeight: '900', fontSize: 25, marginBottom: 28 }, title: { color: '#fff', fontSize: 30, fontWeight: '900' }, helper: { color: '#aaa', marginTop: 10, marginBottom: 25, lineHeight: 21 }, input: { color: '#fff', backgroundColor: '#202020', borderRadius: 12, padding: 15, marginBottom: 12 }, button: { backgroundColor: pink, borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 5 }, buttonText: { color: '#fff', fontWeight: '900', fontSize: 16 }, toggle: { color: '#ddd', textAlign: 'center', marginTop: 23, fontWeight: '600' } });
