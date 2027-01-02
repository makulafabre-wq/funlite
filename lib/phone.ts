import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from './supabase';

/** Default country for numbers typed without +code (Uganda). */
const DEFAULT_CODE = '256';
const PENDING_PHOTO = 'signup-photo';

/**
 * Turns any way people write a number into one form, +256772123456, so the
 * same person matches whether a contact is saved as 0772 123 456, 772123456,
 * 256772123456 or +256 772 123456.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim().replace(/[^\d+]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (s.startsWith('+')) s = `+${s.slice(1).replace(/\+/g, '')}`;
  else if (s.startsWith('0')) s = `+${DEFAULT_CODE}${s.slice(1)}`;
  else if (s.startsWith(DEFAULT_CODE) && s.length >= 12) s = `+${s}`;
  else if (s.length === 9) s = `+${DEFAULT_CODE}${s}`;
  else s = `+${s}`;
  const digits = s.slice(1);
  if (!/^\d{8,15}$/.test(digits)) return null;
  return s;
}

/** Pretty version for showing: +256 772 123 456 */
export function showPhone(p: string) {
  const m = p.match(/^\+256(\d{3})(\d{3})(\d{3})$/);
  return m ? `+256 ${m[1]} ${m[2]} ${m[3]}` : p;
}

export async function myPhone(me: string): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('user_phones').select('phone').eq('user_id', me).maybeSingle();
  return (data?.phone as string | undefined) ?? null;
}

/** Saves the person's number. Returns a message to show when it can't. */
export async function savePhone(me: string, raw: string): Promise<{ ok: true; phone: string } | { ok: false; message: string }> {
  if (!supabase) return { ok: false, message: 'Please try again in a little while.' };
  const phone = normalizePhone(raw);
  if (!phone) return { ok: false, message: 'That doesn’t look like a phone number. Try 0772 123456 or +256 772 123456.' };
  const { error } = await supabase.from('user_phones').upsert({ user_id: me, phone }, { onConflict: 'user_id' });
  if (error) {
    if (error.code === '23505') return { ok: false, message: 'This number is already on another Streamy account.' };
    return { ok: false, message: 'Couldn’t save your number. Check your internet and try again.' };
  }
  return { ok: true, phone };
}

/** Keep the optional sign-up photo on the phone until the account is confirmed and signed in. */
export async function keepSignupPhoto(uri: string | null) {
  if (!uri) { await AsyncStorage.removeItem(PENDING_PHOTO); return; }
  try {
    const dest = `${FileSystem.documentDirectory}signup-photo-${Date.now()}.jpg`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    await AsyncStorage.setItem(PENDING_PHOTO, dest);
  } catch { /* the photo is optional */ }
}

let syncing = false;
/**
 * After sign-up + first sign-in: save the number typed at sign-up and the
 * optional photo. Runs quietly and only once; nothing breaks if it can't.
 */
export async function finishSignupExtras() {
  if (!supabase || syncing) return;
  syncing = true;
  try {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return;
    const typed = (user.user_metadata?.phone as string | undefined) ?? null;
    if (typed && !(await myPhone(user.id))) await savePhone(user.id, typed);
    const photo = await AsyncStorage.getItem(PENDING_PHOTO);
    if (photo) {
      try {
        const { data: row } = await supabase.from('profiles').select('avatar_url,chat_avatar_url').eq('id', user.id).maybeSingle();
        if (row && !row.avatar_url) {
          const buffer = await (await fetch(photo)).arrayBuffer();
          const path = `${user.id}/${Date.now()}.jpg`;
          const { error } = await supabase.storage.from('avatars').upload(path, buffer, { contentType: 'image/jpeg', upsert: true });
          if (!error) await supabase.from('profiles').update({ avatar_url: path, ...(row.chat_avatar_url ? {} : { chat_avatar_url: path }) }).eq('id', user.id);
          if (error) return; // try again next time
        }
        await AsyncStorage.removeItem(PENDING_PHOTO);
        void FileSystem.deleteAsync(photo, { idempotent: true }).catch(() => undefined);
      } catch { /* offline: try next time */ }
    }
  } finally { syncing = false; }
}

if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) setTimeout(() => void finishSignupExtras(), 1500);
  });
}
