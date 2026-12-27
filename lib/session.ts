import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

/** Where Supabase keeps the signed-in session on the phone. */
function storageKey(): string {
  const fromClient = (supabase?.auth as unknown as { storageKey?: string } | undefined)?.storageKey;
  if (fromClient) return fromClient;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
  const host = url.replace(/^https?:\/\//, '').split(/[/.:]/)[0];
  return host ? `sb-${host}-auth-token` : '';
}

/**
 * The session saved on the phone, even when its access pass has run out.
 * Offline, Supabase can't renew the pass, so getSession() answers "nobody" —
 * but the person never signed out. Like WhatsApp, we keep them in and show
 * their saved chats; the pass renews by itself when the internet is back.
 * Signing out removes this, so it never keeps a signed-out person in.
 */
export async function storedSession(): Promise<Session | null> {
  const key = storageKey();
  if (!key) return null;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session> & { currentSession?: Session };
    const s = (parsed.currentSession ?? parsed) as Session;
    if (!s?.access_token || !s?.refresh_token) return null;
    if (!s.user?.id) {
      const userRaw = await AsyncStorage.getItem(`${key}-user`);
      const user = userRaw ? (JSON.parse(userRaw) as { user?: Session['user'] }).user : undefined;
      if (!user?.id) return null;
      return { ...s, user };
    }
    return s;
  } catch { return null; }
}

/** Same shape as supabase.auth.getSession(), but keeps people signed in while offline. */
export async function getSessionSafe(): Promise<{ data: { session: Session | null } }> {
  if (!supabase) return { data: { session: null } };
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session) return { data };
  } catch { /* offline */ }
  return { data: { session: await storedSession() } };
}

// Renew the pass while the app is open and stop when it's in the background, as Supabase advises for phones.
if (supabase) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase?.auth.startAutoRefresh();
    else void supabase?.auth.stopAutoRefresh();
  });
}

/**
 * The signed-in session, kept up to date. Every screen that uses this
 * refreshes by itself when someone signs in or out, so tabs that stay open
 * in the background never show an old account. Offline, it keeps the saved
 * account instead of showing "Sign in".
 */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void getSessionSafe().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (!alive) return;
      if (next || event === 'SIGNED_OUT') { setSession(next); setReady(true); return; }
      // No session but not a sign-out (usually offline): keep the saved account.
      void storedSession().then((saved) => { if (!alive) return; setSession(saved); setReady(true); });
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);
  return { session, userId: session?.user.id, ready };
}
