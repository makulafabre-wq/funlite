import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../components/AppText';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { BrandLogo } from '../components/BrandLogo';
import { authParams, completeAuthFromParams } from '../lib/auth-links';

/**
 * The app lands here when the browser hands a sign-in back with
 * com.funtok.app://oauth-callback?... (Google, email confirmation, email
 * link, password reset). Before, there was no screen for this link, so the
 * app fell back to the sign-in page without finishing.
 */
export default function OAuthCallbackScreen() {
  const search = useLocalSearchParams<Record<string, string>>();
  const url = Linking.useURL();
  const [message, setMessage] = useState('');
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    const fromUrl = url ? authParams(url) : null;
    const pick = (name: string) => (typeof search[name] === 'string' ? search[name] : undefined);
    const params = {
      accessToken: fromUrl?.accessToken ?? pick('access_token'),
      refreshToken: fromUrl?.refreshToken ?? pick('refresh_token'),
      code: fromUrl?.code ?? pick('code'),
      type: fromUrl?.type ?? pick('type'),
      error: fromUrl?.error ?? pick('error_description') ?? pick('error'),
    };
    if (!params.accessToken && !params.code && !params.error && !url) return; // wait for the link
    done.current = true;
    void completeAuthFromParams(params).then((result) => {
      if (result.ok) router.replace(result.next);
      else setMessage(result.message);
    });
  }, [url, search]);

  return <View style={styles.page}>
    <BrandLogo />
    {message ? <>
      <Text allowFontScaling={false} style={styles.title}>Sign-in didn’t finish</Text>
      <Text allowFontScaling={false} style={styles.subtitle}>{message}</Text>
      <Pressable onPress={() => router.replace('/auth')} style={styles.button}><Text allowFontScaling={false} style={styles.buttonText}>Back to sign in</Text></Pressable>
    </> : <>
      <ActivityIndicator color="#FB2C5F" size="large" />
      <Text allowFontScaling={false} style={styles.subtitle}>Signing you in…</Text>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  title: { color: '#F8F8F8', fontSize: 20, fontWeight: '800', marginTop: 8 },
  subtitle: { color: '#97989F', fontSize: 14, textAlign: 'center' },
  button: { marginTop: 8, backgroundColor: '#FB2C5F', borderRadius: 12, paddingHorizontal: 28, paddingVertical: 13 },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
