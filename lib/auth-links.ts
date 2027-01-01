import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

export const APP_ORIGIN = 'https://funtok-africa.lovable.app';
/** The website page that hands the sign-in back to the app (com.funtok.app://oauth-callback). */
export const NATIVE_RETURN_URL = `${APP_ORIGIN}/native-auth-callback`;
export const NATIVE_CALLBACK = 'com.funtok.app://oauth-callback';
const RECOVERY_KEY = 'funtok:password-reset-requested';

/** Split a link by hand; never trust `new URL` with custom schemes on older Android. */
export function authParams(rawUrl: string) {
  const text = String(rawUrl || '');
  const hashAt = text.indexOf('#');
  const beforeHash = hashAt >= 0 ? text.slice(0, hashAt) : text;
  const hash = hashAt >= 0 ? text.slice(hashAt + 1) : '';
  const queryAt = beforeHash.indexOf('?');
  const query = new URLSearchParams(queryAt >= 0 ? beforeHash.slice(queryAt + 1) : '');
  const fragment = new URLSearchParams(hash);
  const get = (name: string) => query.get(name) ?? fragment.get(name) ?? undefined;
  return {
    accessToken: get('access_token'),
    refreshToken: get('refresh_token'),
    code: get('code'),
    type: get('type'),
    error: get('error_description') ?? get('error'),
  };
}

export async function markPasswordResetRequested() {
  await AsyncStorage.setItem(RECOVERY_KEY, String(Date.now()));
}

async function takePasswordResetMarker() {
  const value = await AsyncStorage.getItem(RECOVERY_KEY);
  if (!value) return false;
  await AsyncStorage.removeItem(RECOVERY_KEY);
  return Date.now() - Number(value) < 2 * 60 * 60 * 1000;
}

/**
 * Finish a sign-in from a returned link (Google, email confirmation, email
 * sign-in link or password reset). Returns where the app should go next.
 */
export async function completeAuthFromParams(params: ReturnType<typeof authParams>): Promise<{ ok: true; next: '/' | '/new-password' } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: 'Streamy isn’t connected yet. Please update the app.' };
  if (params.error) return { ok: false, message: friendlyAuthError({ message: params.error }) };
  try {
    if (params.accessToken && params.refreshToken) {
      const { error } = await supabase.auth.setSession({ access_token: params.accessToken, refresh_token: params.refreshToken });
      if (error) throw error;
    } else if (params.code) {
      const { error } = await supabase.auth.exchangeCodeForSession(params.code);
      if (error) throw error;
    } else {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return { ok: false, message: 'This sign-in link is incomplete. Please try again.' };
    }
    const recovery = params.type === 'recovery' || (await takePasswordResetMarker());
    return { ok: true, next: recovery ? '/new-password' : '/' };
  } catch (error) {
    return { ok: false, message: friendlyAuthError(error) };
  }
}

/** Streamy-style messages instead of raw server errors. */
export function friendlyAuthError(error: unknown) {
  const e = (error ?? {}) as { message?: string; code?: string; status?: number };
  const message = String(e.message ?? '').toLowerCase();
  if (e.code === 'invalid_credentials' || message.includes('invalid login credentials')) return 'That email and password don’t match. Try again, or tap “Forgot password?”. If you joined with Google, use Continue with Google.';
  if (e.code === 'email_not_confirmed' || message.includes('email not confirmed')) return 'Confirm your email first. We sent you a link.';
  if (e.code === 'user_already_exists' || message.includes('already registered')) return 'This email already has a Streamy account. Sign in instead.';
  if (e.code === 'weak_password' || message.includes('password should')) return 'Pick a stronger password. Use at least 6 characters.';
  if (e.status === 429 || message.includes('rate limit') || message.includes('security purposes')) return 'Too many tries. Wait a minute and try again.';
  if (message.includes('expired') || message.includes('invalid') && message.includes('token')) return 'This link has expired. Ask for a new one.';
  if (message.includes('network') || message.includes('fetch') || message.includes('failed to')) return 'No connection. Check your internet and try again.';
  return 'Something went wrong. Please try again.';
}
