import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/AppText';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { keepSignupPhoto, normalizePhone } from '../lib/phone';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../lib/supabase';
import { BrandLogo } from '../components/BrandLogo';
import { APP_ORIGIN, NATIVE_CALLBACK, NATIVE_RETURN_URL, authParams, completeAuthFromParams, friendlyAuthError, markPasswordResetRequested } from '../lib/auth-links';

const pink = '#FB2C5F';
type Mode = 'signin' | 'signup' | 'forgot' | 'link';

export default function AuthScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<Mode>('signin');
  const [busy, setBusy] = useState(false);
  const [waitingFor, setWaitingFor] = useState('');
  const [sentTo, setSentTo] = useState('');
  const passwordRef = useRef('');
  passwordRef.current = password;

  const leave = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };

  // Already signed in (for example the confirmation link opened the app): go straight in.
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) router.replace('/');
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // After sign-up, keep checking quietly: the moment the email is confirmed
  // (on this phone or any other device), sign in automatically.
  useEffect(() => {
    if (!waitingFor || !supabase) return;
    const client = supabase;
    let stop = false;
    const timer = setInterval(async () => {
      if (stop || !passwordRef.current) return;
      const { data } = await client.auth.signInWithPassword({ email: waitingFor, password: passwordRef.current });
      if (!stop && data.session) { stop = true; router.replace('/'); }
    }, 6000);
    return () => { stop = true; clearInterval(timer); };
  }, [waitingFor]);

  const notReady = () => { Alert.alert('Streamy isn’t connected', 'Please update the app and try again.'); };

  const signInWithGoogle = async () => {
    if (!supabase) return notReady();
    if (busy) return;
    setBusy(true);
    try {
      const state = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const query = new URLSearchParams({ provider: 'google', redirect_uri: NATIVE_RETURN_URL, prompt: 'select_account', state }).toString();
      const result = await WebBrowser.openAuthSessionAsync(`${APP_ORIGIN}/~oauth/initiate?${query}`, NATIVE_CALLBACK);
      // On some phones Android opens the app's sign-in return screen directly instead; that screen finishes sign-in.
      if (result.type !== 'success') return;
      const done = await completeAuthFromParams(authParams(result.url));
      if (done.ok) router.replace(done.next);
      else Alert.alert('Google sign-in didn’t finish', done.message);
    } catch (error) {
      Alert.alert('Google sign-in didn’t finish', friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!supabase) return notReady();
    if (busy) return;
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim().replace(/\s+/g, ' ');
    if (mode === 'signup' && cleanName.length < 2) { Alert.alert('Add your profile name', 'This is the name people see and search for on Streamy.'); return; }
    const cleanPhone = normalizePhone(phone);
    if (mode === 'signup' && !cleanPhone) { Alert.alert('Add your phone number', 'Friends who have your number find you in Chat. Try 0772 123456 or +256 772 123456.'); return; }
    if (!cleanEmail || !cleanEmail.includes('@')) { Alert.alert('Check your email', 'Enter the email address you use for Streamy.'); return; }
    if ((mode === 'signin' || mode === 'signup') && !password) { Alert.alert('Missing password', 'Enter your password.'); return; }
    if (mode === 'signup' && password.length < 6) { Alert.alert('Password too short', 'Use at least 6 characters.'); return; }
    setBusy(true);
    try {
      if (mode === 'forgot') {
        await markPasswordResetRequested();
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo: NATIVE_RETURN_URL });
        if (error) throw error;
        setSentTo(cleanEmail);
      } else if (mode === 'link') {
        const { error } = await supabase.auth.signInWithOtp({ email: cleanEmail, options: { emailRedirectTo: NATIVE_RETURN_URL, shouldCreateUser: false } });
        if (error) throw error;
        setSentTo(cleanEmail);
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: cleanEmail, password, options: { emailRedirectTo: NATIVE_RETURN_URL, data: { full_name: cleanName.slice(0, 50), name: cleanName.slice(0, 50), phone: cleanPhone } } });
        await keepSignupPhoto(photo);
        if (error) throw error;
        if (data.session) router.replace('/');
        else setWaitingFor(cleanEmail);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) {
          if (error.code === 'email_not_confirmed' || error.message.toLowerCase().includes('email not confirmed')) { setWaitingFor(cleanEmail); return; }
          throw error;
        }
        router.replace('/');
      }
    } catch (error) {
      Alert.alert(mode === 'signup' ? 'Couldn’t create account' : mode === 'signin' ? 'Couldn’t sign in' : 'Email not sent', friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!supabase || !waitingFor || busy) return;
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email: waitingFor, options: { emailRedirectTo: NATIVE_RETURN_URL } });
    setBusy(false);
    Alert.alert(error ? 'Email not sent' : 'Email sent', error ? friendlyAuthError(error) : 'Check your inbox and spam folder.');
  };

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!result.canceled) setPhoto(result.assets[0].uri);
  };

  const switchMode = (next: Mode) => { setMode(next); setSentTo(''); setWaitingFor(''); };

  if (waitingFor || sentTo) {
    const confirming = !!waitingFor;
    return <SafeAreaView style={styles.page}><View pointerEvents="none" style={styles.glowPink} /><View style={styles.content}>
      <BrandLogo />
      <Text allowFontScaling={false} style={styles.heading}>Check your email</Text>
      <Text allowFontScaling={false} style={styles.subtitle}>{confirming
        ? `We sent a confirmation link to ${waitingFor}. Tap it, and Streamy will sign you in here automatically.`
        : mode === 'forgot' ? `We sent a password reset link to ${sentTo}. Open it on this phone to set a new password.`
        : `We sent a sign-in link to ${sentTo}. Open it on this phone to sign in.`}</Text>
      {confirming && <View style={styles.waitingRow}><ActivityIndicator color={pink} /><Text allowFontScaling={false} style={styles.or}>Waiting for confirmation…</Text></View>}
      {confirming && <Pressable disabled={busy} onPress={() => void resend()}><Text allowFontScaling={false} style={styles.resend}>Resend email</Text></Pressable>}
      <Pressable onPress={() => switchMode('signin')}><Text allowFontScaling={false} style={styles.toggle}>Back to sign in</Text></Pressable>
    </View></SafeAreaView>;
  }

  const title = mode === 'signup' ? 'Join Streamy' : mode === 'forgot' ? 'Reset password' : mode === 'link' ? 'Sign in with email link' : 'Welcome back';
  const action = mode === 'signup' ? 'Create account' : mode === 'forgot' ? 'Send reset link' : mode === 'link' ? 'Send sign-in link' : 'Sign in';
  const needsPassword = mode === 'signin' || mode === 'signup';

  return <SafeAreaView style={styles.page}><View pointerEvents="none" style={styles.glowPink} /><View pointerEvents="none" style={styles.glowPurple} />
    <Pressable hitSlop={12} onPress={leave}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable>
    <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <BrandLogo />
        <Text allowFontScaling={false} style={styles.heading}>{title}</Text>
        <Text allowFontScaling={false} style={styles.subtitle}>{mode === 'forgot' ? 'We’ll email you a link to set a new password.' : mode === 'link' ? 'No password needed. We’ll email you a link.' : 'Sign in to your Fun Side and Chat Side.'}</Text>
        {needsPassword && <>
          <Pressable disabled={busy} onPress={() => void signInWithGoogle()} style={styles.googleButton}><Text allowFontScaling={false} style={styles.googleMark}>G</Text><Text allowFontScaling={false} style={styles.googleText}>{busy ? 'Please wait…' : 'Continue with Google'}</Text></Pressable>
          <View style={styles.divider}><View style={styles.rule} /><Text allowFontScaling={false} style={styles.or}>or</Text><View style={styles.rule} /></View>
        </>}
        {mode === 'signup' && <Pressable disabled={busy} onPress={() => void pickPhoto()} style={styles.photoRow} accessibilityLabel="Add a profile photo (optional)">
          <View style={styles.photoCircle}>{photo ? <Image source={{ uri: photo }} style={styles.photoImage} /> : <Feather name="camera" size={22} color="#97989F" />}</View>
          <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.photoTitle}>{photo ? 'Change photo' : 'Add a profile photo'}</Text><Text allowFontScaling={false} style={styles.photoHint}>Optional. You can add one later.</Text></View>
          {photo && <Pressable hitSlop={10} onPress={() => setPhoto(null)} accessibilityLabel="Remove photo"><Feather name="x" size={18} color="#97989F" /></Pressable>}
        </Pressable>}
        {mode === 'signup' && <TextInput allowFontScaling={false} editable={!busy} value={name} onChangeText={setName} placeholder="Profile name (people will see this)" placeholderTextColor="#97989F" autoCapitalize="words" autoComplete="name" maxLength={50} returnKeyType="next" style={styles.input} />}
        {mode === 'signup' && <TextInput allowFontScaling={false} editable={!busy} value={phone} onChangeText={setPhone} placeholder="Phone number, e.g. 0772 123456" placeholderTextColor="#97989F" keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={20} returnKeyType="next" style={styles.input} />}
        <TextInput allowFontScaling={false} editable={!busy} value={email} onChangeText={setEmail} placeholder="Email address" placeholderTextColor="#97989F" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType={needsPassword ? 'next' : 'send'} onSubmitEditing={() => { if (!needsPassword) void submit(); }} style={styles.input} />
        {needsPassword && <TextInput allowFontScaling={false} editable={!busy} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor="#97989F" secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} returnKeyType="done" onSubmitEditing={() => void submit()} style={styles.input} />}
        {mode === 'signin' && <Pressable onPress={() => switchMode('forgot')} style={{ alignSelf: 'flex-end' }}><Text allowFontScaling={false} style={styles.forgot}>Forgot password?</Text></Pressable>}
        <Pressable disabled={busy} onPress={() => void submit()} style={[styles.button, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#fff" /> : <Text allowFontScaling={false} style={styles.buttonText}>{action}</Text>}</Pressable>
        {mode === 'signin' && <Pressable disabled={busy} onPress={() => switchMode('link')}><Text allowFontScaling={false} style={styles.resend}>Email me a sign-in link instead</Text></Pressable>}
        <Pressable disabled={busy} onPress={() => switchMode(mode === 'signin' ? 'signup' : 'signin')}><Text allowFontScaling={false} style={styles.toggle}>{mode === 'signin' ? 'New to Streamy? Create an account' : mode === 'signup' ? 'Already have an account? Sign in' : 'Back to sign in'}</Text></Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000', padding: 20, overflow: 'hidden' },
  keyboard: { flex: 1 },
  glowPink: { position: 'absolute', top: 100, right: -120, width: 280, height: 280, borderRadius: 140, backgroundColor: 'rgba(251,44,95,0.12)' },
  glowPurple: { position: 'absolute', bottom: 60, left: -150, width: 320, height: 320, borderRadius: 160, backgroundColor: 'rgba(135,72,255,0.1)' },
  back: { color: '#fff', fontSize: 38 },
  content: { flexGrow: 1, justifyContent: 'center', paddingBottom: 30, gap: 12 },
  waitingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 6 },
  forgot: { color: '#97989F', fontSize: 12, fontWeight: '600' },
  heading: { fontFamily: 'display', color: '#fff', fontSize: 27, fontWeight: '900', textAlign: 'center', marginTop: 12 },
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
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: 'rgba(32,32,32,0.94)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderRadius: 12, padding: 10 },
  photoCircle: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#1C1D21', borderWidth: 1.5, borderColor: 'rgba(251,44,95,0.6)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoImage: { width: 54, height: 54 },
  photoTitle: { color: '#fff', fontWeight: '700', fontSize: 14 },
  photoHint: { color: '#97989F', fontSize: 12, marginTop: 2 },
  resend: { color: pink, textAlign: 'center', marginTop: 6, fontWeight: '700', fontSize: 12 },
});
