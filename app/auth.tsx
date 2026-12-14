import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';
import { BrandLogo } from '../components/BrandLogo';

const pink = '#fe2c55';
export default function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const signInWithGoogle = async () => {
    if (!supabase) { Alert.alert('Backend not configured', 'Add the Supabase URL and anon key to your .env file.'); return; }
    const redirectUrl = AuthSession.makeRedirectUri({ scheme: 'funtok', path: 'auth' });
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectUrl, skipBrowserRedirect: true },
    });
    if (error) { Alert.alert('Google sign-in failed', error.message); return; }
    if (!data.url) { Alert.alert('Google sign-in failed', 'No authorization URL was returned.'); return; }
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
    if (result.type !== 'success') return;
    const url = new URL(result.url);
    const code = url.searchParams.get('code');
    if (!code) {
      const fragment = new URLSearchParams(url.hash.replace(/^#/, ''));
      const accessToken = fragment.get('access_token');
      const refreshToken = fragment.get('refresh_token');
      if (accessToken && refreshToken) {
        const sessionResult = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (sessionResult.error) Alert.alert('Google sign-in failed', sessionResult.error.message);
        else router.replace('/');
      } else {
        Alert.alert('Google sign-in failed', 'The callback did not contain a valid sign-in result.');
      }
      return;
    }
    const sessionResult = await supabase.auth.exchangeCodeForSession(code);
    if (sessionResult.error) Alert.alert('Google sign-in failed', sessionResult.error.message);
    else router.replace('/');
  };
  const submit = async () => {
    if (!supabase) { Alert.alert('Backend not configured', 'Add the Supabase URL and anon key to your .env file.'); return; }
    const result = creating ? await supabase.auth.signUp({ email: email.trim(), password }) : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (result.error) Alert.alert(creating ? 'Could not create account' : 'Sign in failed', result.error.message);
    else if (creating && !result.data.session) Alert.alert('Check your email', 'Confirm your email to finish creating your account.');
    else router.replace('/');
  };
  return <SafeAreaView style={styles.page}><Pressable onPress={() => router.back()}><Text style={styles.back}>‹</Text></Pressable><View style={styles.content}><BrandLogo /><Pressable onPress={() => void signInWithGoogle()} style={styles.googleButton}><Text style={styles.googleMark}>G</Text><Text style={styles.googleText}>Continue with Google</Text></Pressable><View style={styles.divider}><View style={styles.rule} /><Text style={styles.or}>or</Text><View style={styles.rule} /></View><TextInput value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor="#888" autoCapitalize="none" keyboardType="email-address" style={styles.input} /><TextInput value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#888" secureTextEntry style={styles.input} /><Pressable onPress={() => void submit()} style={styles.button}><Text style={styles.buttonText}>{creating ? 'Create account' : 'Sign in'}</Text></Pressable><Pressable onPress={() => setCreating((v) => !v)}><Text style={styles.toggle}>{creating ? 'Already have an account? Sign in' : 'New to Funtok? Create an account'}</Text></Pressable></View></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080808', padding: 20 },
  back: { color: '#fff', fontSize: 38 },
  content: { flex: 1, justifyContent: 'center', paddingBottom: 50, gap: 12 },
  googleButton: { height: 48, borderRadius: 9, backgroundColor: '#131314', borderWidth: 1, borderColor: '#777', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, marginTop: 26 },
  googleMark: { color: '#4285f4', fontSize: 18, fontWeight: '900' },
  googleText: { color: '#e3e3e3', fontSize: 14, fontWeight: '600' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 2 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: '#383838' },
  or: { color: '#888', fontSize: 12 },
  input: { color: '#fff', backgroundColor: '#202020', borderRadius: 10, paddingHorizontal: 15, minHeight: 48 },
  button: { backgroundColor: pink, borderRadius: 10, minHeight: 48, padding: 14, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  toggle: { color: '#aaa', textAlign: 'center', marginTop: 9, fontWeight: '500', fontSize: 13 },
});
