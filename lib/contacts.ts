import * as Contacts from 'expo-contacts';
import { Linking } from 'react-native';
import { supabase } from './supabase';
import { readCache, writeCache } from './offline';
import { avatarUrl } from './avatar';
import { normalizePhone } from './phone';

export type Friend = { id: string; contactName: string; phone: string; name: string; username: string; avatar: string | null };

const key = (me: string) => `contacts-on-streamy:${me}`;

/** People from your phone contacts who are on Streamy, saved on the phone so they show offline. */
export async function savedFriends(me: string): Promise<Friend[]> {
  return (await readCache<Friend[]>(key(me))) ?? [];
}

/** Also loads the list saved to your account (from another phone, or before reinstalling). */
export async function accountFriends(me: string): Promise<Friend[]> {
  if (!supabase) return savedFriends(me);
  const { data, error } = await supabase.from('contacts').select('contact_user_id,name,phone').eq('owner_id', me);
  if (error) return savedFriends(me);
  const friends = await withProfiles((data ?? []).map((r) => ({ id: r.contact_user_id as string, contactName: (r.name as string) || '', phone: (r.phone as string) || '' })));
  await writeCache(key(me), friends);
  return friends;
}

async function withProfiles(rows: Array<{ id: string; contactName: string; phone: string }>): Promise<Friend[]> {
  if (!supabase || !rows.length) return [];
  const client = supabase;
  const { data: people } = await client.from('profiles').select('id,username,display_name,chat_display_name,chat_avatar_url,avatar_url').in('id', rows.map((r) => r.id));
  const byId = Object.fromEntries((people ?? []).map((p) => [p.id, p]));
  const out = await Promise.all(rows.filter((r) => byId[r.id]).map(async (r) => {
    const p = byId[r.id];
    return { ...r, name: p.chat_display_name || p.display_name || p.username, username: p.username, avatar: await avatarUrl(client, p.chat_avatar_url || p.avatar_url).catch(() => null) };
  }));
  return out.sort((a, b) => (a.contactName || a.name).localeCompare(b.contactName || b.name));
}

export type FindResult = { ok: true; friends: Friend[]; checked: number } | { ok: false; reason: 'denied' | 'blocked' | 'offline' };

/**
 * Asks to read contacts, then checks which numbers belong to Streamy accounts.
 * Only numbers that match a Streamy account are saved (to your own list, only you can see it).
 */
export async function findFriends(me: string, onProgress?: (done: number, total: number) => void): Promise<FindResult> {
  if (!supabase) return { ok: false, reason: 'offline' };
  const client = supabase;
  const current = await Contacts.getPermissionsAsync();
  let granted = current.granted;
  if (!granted) {
    if (!current.canAskAgain) return { ok: false, reason: 'blocked' };
    granted = (await Contacts.requestPermissionsAsync()).granted;
  }
  if (!granted) return { ok: false, reason: 'denied' };

  const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Name] });
  const names = new Map<string, string>();
  for (const c of data) for (const n of c.phoneNumbers ?? []) {
    const p = normalizePhone(n.number || n.digits);
    if (p && !names.has(p)) names.set(p, c.name || '');
  }
  const { data: mine } = await client.from('user_phones').select('phone').eq('user_id', me).maybeSingle();
  if (mine?.phone) names.delete(mine.phone as string);
  const numbers = [...names.keys()].slice(0, 3000);

  const matches: Array<{ id: string; contactName: string; phone: string }> = [];
  let done = 0; let failed = 0;
  const queue = [...numbers];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const { data: id, error } = await client.rpc('find_user_by_phone', { _phone: p });
      if (error) failed++;
      else if (id && id !== me && !matches.some((m) => m.id === id)) matches.push({ id: id as string, contactName: names.get(p) || '', phone: p });
      done++; if (done % 10 === 0 || done === numbers.length) onProgress?.(done, numbers.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  if (numbers.length && failed === numbers.length) return { ok: false, reason: 'offline' };

  if (matches.length) {
    await client.from('contacts').upsert(matches.map((m) => ({ owner_id: me, contact_user_id: m.id, name: m.contactName.slice(0, 80) || null, phone: m.phone })), { onConflict: 'owner_id,contact_user_id' });
  }
  const before = await savedFriends(me);
  const merged = await withProfiles([...matches, ...before.filter((b) => !matches.some((m) => m.id === b.id))]);
  await writeCache(key(me), merged);
  return { ok: true, friends: merged, checked: numbers.length };
}

export type AddResult = { ok: true; friend: Friend; friends: Friend[] } | { ok: false; message: string; notOnStreamy?: boolean };

/** Add one contact by typing their name and Streamy phone number, like WhatsApp's New contact. */
export async function addContact(me: string, name: string, rawPhone: string): Promise<AddResult> {
  if (!supabase) return { ok: false, message: 'Please try again in a little while.' };
  const phone = normalizePhone(rawPhone);
  if (!phone) return { ok: false, message: 'That doesn’t look like a phone number. Try 0772 123456 or +256 772 123456.' };
  const { data: id, error } = await supabase.rpc('find_user_by_phone', { _phone: phone });
  if (error) return { ok: false, message: 'Connect to the internet and try again.' };
  if (!id) return { ok: false, notOnStreamy: true, message: 'This number isn’t on Streamy yet.' };
  if (id === me) return { ok: false, message: 'That’s your own number.' };
  const contactName = name.trim().slice(0, 80);
  const { error: saveError } = await supabase.from('contacts').upsert({ owner_id: me, contact_user_id: id, name: contactName || null, phone }, { onConflict: 'owner_id,contact_user_id' });
  if (saveError) return { ok: false, message: 'Couldn’t save the contact. Please try again.' };
  const before = await savedFriends(me);
  const friends = await withProfiles([{ id: id as string, contactName, phone }, ...before.filter((b) => b.id !== id)]);
  await writeCache(key(me), friends);
  const friend = friends.find((f) => f.id === id);
  return friend ? { ok: true, friend, friends } : { ok: false, message: 'Couldn’t find that account.' };
}

export const openPhoneSettings = () => void Linking.openSettings();
