import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';
import { BrandLogo } from '../components/BrandLogo';

const pink = '#FB2C5F';
const appOrigin = 'https://funtok-africa.lovable.app';
const nativeCallback = 'com.funtok.app://oauth-callback';

function authErrorMessage(error: { message: string; code?: string; status?: number }) {
  const message = error.message.toLowerCase();
  if (error.code === 'invalid_credentials' || message.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (error.code === 'email_not_confirmed' || message.includes('email not confirmed')) return 'Confirm your email before signing in.';
  if (error.status === 429 || message.includes('rate limit')) return 'Too many attempts. Wait a moment and try again.';
  if (message.includes('fetch') || message.includes('network')) return 'Could not connect. Check your internet connection and try again.';
  if (error.code === 'user_already_exists' || message.includes('user already registered')) return 'This email already has an account. Sign in instead.';
  return error.message || 'Could not complete sign-in. Please try again.';
}

export default function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmationEmail, setConfirmationEmail] = useState('');
  const signInWithGoogle = async () => {
    if (!supabase) { Alert.alert('Backend not configured', 'Add the Supabase URL and anon key to your .env file.'); return; }
    if (busy) return;
    setBusy(true);
    try {
      const state = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const broker = new URL(`${appOrigin}/~oauth/initiate`);
      broker.search = new URLSearchParams({
        provider: 'google',
        redirect_uri: `${appOrigin}/native-auth-callback`,
        prompt: 'select_account',
        state,
      }).toString();
      const result = await WebBrowser.openAuthSessionAsync(broker.href, nativeCallback);
      if (result.type !== 'success') return;
      const text = result.url;
      const queryStart = text.indexOf('?');
      const hashStart = text.indexOf('#');
      const query = queryStart >= 0 ? text.slice(queryStart + 1, hashStart >= 0 ? hashStart : undefined) : '';
      const fragment = hashStart >= 0 ? text.slice(hashStart + 1) : '';
      const queryParams = new URLSearchParams(query);
      const fragmentParams = new URLSearchParams(fragment);
      const accessToken = queryParams.get('access_token') ?? fragmentParams.get('access_token');
      const refreshToken = queryParams.get('refresh_token') ?? fragmentParams.get('refresh_token');
      if (!accessToken || !refreshToken) {
        Alert.alert('Google sign-in failed', 'The callback did not include a valid session. Please try again.');
        return;
      }
      const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (error) throw error;
      router.replace('/');
    } catch (error) {
      Alert.alert('Google sign-in failed', authErrorMessage(error instanceof Error ? { message: error.message } : { message: 'Please try again.' }));
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (!supabase) { Alert.alert('Backend not configured', 'Add the Supabase URL and anon key to your .env file.'); return; }
    if (busy) return;
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) { Alert.alert('Missing details', 'Enter your email and password.'); return; }
    if (creating && password.length < 6) { Alert.alert('Password too short', 'Use at least 6 characters.'); return; }
    setBusy(true);
    try {
      const result = creating
        ? await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: { emailRedirectTo: `${appOrigin}/auth-callback` },
          })
        : await supabase.auth.signInWithPassword({ email: cleanEmail, password });
      if (result.error) {
        if (result.error.code === 'email_not_confirmed' || result.error.message.toLowerCase().includes('email not confirmed')) {
          setConfirmationEmail(cleanEmail);
        }
        throw result.error;
      }
      if (creating && !result.data.session) {
        setConfirmationEmail(cleanEmail);
        Alert.alert('Check your email', 'Confirm your email to finish creating your account.');
      } else {
        router.replace('/');
      }
    } catch (error) {
      const detail = authErrorMessage(error instanceof Error ? { message: error.message, ...('code' in error ? { code: String(error.code) } : {}), ...('status' in error ? { status: Number(error.status) } : {}) } : { message: 'Please try again.' });
      Alert.alert(creating ? 'Could not create account' : 'Sign in failed', detail);
    } finally {
      setBusy(false);
    }
  };
  const resendConfirmation = async () => {
    if (!supabase || !confirmationEmail || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: confirmationEmail,
        options: { emailRedirectTo: `${appOrigin}/auth-callback` },
      });
      if (error) throw error;
      Alert.alert('Email sent', 'Check your inbox and spam folder for the confirmation link.');
    } catch (error) {
      Alert.alert('Could not resend email', authErrorMessage(error instanceof Error ? { message: error.message } : { message: 'Please try again.' }));
    } finally {
      setBusy(false);
    }
  };
  return <SafeAreaView style={styles.page}><View pointerEvents="none" style={styles.glowPink} /><View pointerEvents="none" style={styles.glowPurple} /><Pressable onPress={() => router.back()}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable><KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={styles.content}><BrandLogo /><Text allowFontScaling={false} style={styles.heading}>{creating ? 'Join Funtok' : 'Welcome back'}</Text><Text allowFontScaling={false} style={styles.subtitle}>Sign in to your Fun Side and Chat Side.</Text><Pressable disabled={busy} onPress={() => void signInWithGoogle()} style={styles.googleButton}><Text allowFontScaling={false} style={styles.googleMark}>G</Text><Text allowFontScaling={false} style={styles.googleText}>{busy ? 'Please wait…' : 'Continue with Google'}</Text></Pressable><View style={styles.divider}><View style={styles.rule} /><Text allowFontScaling={false} style={styles.or}>or</Text><View style={styles.rule} /></View><TextInput allowFontScaling={false} editable={!busy} value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor="#97989F" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType="next" style={styles.input} /><TextInput allowFontScaling={false} editable={!busy} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#97989F" secureTextEntry autoComplete={creating ? 'new-password' : 'current-password'} returnKeyType="done" onSubmitEditing={() => void submit()} style={styles.input} /><Pressable disabled={busy} onPress={() => void submit()} style={[styles.button, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#fff" /> : <Text allowFontScaling={false} style={styles.buttonText}>{creating ? 'Create account' : 'Sign in'}</Text>}</Pressable>{!!confirmationEmail && <Pressable disabled={busy} onPress={() => void resendConfirmation()}><Text allowFontScaling={false} style={styles.resend}>Resend confirmation email to {confirmationEmail}</Text></Pressable>}<Pressable disabled={busy} onPress={() => { setCreating((v) => !v); setConfirmationEmail(''); }}><Text allowFontScaling={false} style={styles.toggle}>{creating ? 'Already have an account? Sign in' : 'New to Funtok? Create an account'}</Text></Pressable></View></KeyboardAvoidingView></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000', padding: 20, overflow: 'hidden' },
  keyboard: { flex: 1 },
  glowPink: { position: 'absolute', top: 100, right: -120, width: 280, height: 280, borderRadius: 140, backgroundColor: 'rgba(251,44,95,0.12)' },
  glowPurple: { position: 'absolute', bottom: 60, left: -150, width: 320, height: 320, borderRadius: 160, backgroundColor: 'rgba(135,72,255,0.1)' },
  back: { color: '#fff', fontSize: 38 },
  content: { flex: 1, justifyContent: 'center', paddingBottom: 30, gap: 12 },
  heading: { color: '#fff', fontSize: 27, fontWeight: '900', textAlign: 'center', marginTop: 12 },
  subtitle: { color: '#97989F', fontSize: 14, textAlign: 'center', marginBottom: 10 },
  googleButton: { height: 50, borderRadius: 12, backgroundColor: '#131314', borderWidth: 1, borderColor: 'rgba(255,255,255,0.38)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, marginTop: 16 },
  googleMark: { color: '#4285f4', fontSize: 18, fontWeight: '900' },
  googleText: { color: '#e3e3e3', fontSize: 14, fontWeight: '600' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 2 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: '#383838' },
  or: { color: '#97989F', fontSize: 12 },
  input: { color: '#fff', backgroundColor: 'rgba(32,32,32,0.94)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 15, minHeight: 50 },
  button: { backgroundColor: pink, borderRadius: 12, minHeight: 50, padding: 14, alignItems: 'center', justifyContent: 'center', marginTop: 2, shadowColor: pink, shadowOpacity: 0.6, shadowRadius: 16, elevation: 8 },
  disabled: { opacity: 0.7 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  toggle: { color: '#97989F', textAlign: 'center', marginTop: 9, fontWeight: '500', fontSize: 13 },
  resend: { color: pink, textAlign: 'center', marginTop: 6, fontWeight: '700', fontSize: 12 },
});
