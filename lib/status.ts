import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from './supabase';

/**
 * WhatsApp-style statuses. Each status lasts 24 hours, then disappears.
 * They are saved in the "avatars" storage folder of the person who posted
 * them (<user>/status/...), and every status you see is also saved on your
 * phone so it opens offline until it expires.
 */
export const STATUS_HOURS = 24;
const DAY = STATUS_HOURS * 3600 * 1000;
const INDEX_KEY = 'funtok:statuses:v1';
const SEEN_KEY = 'funtok:statuses:seen';
const DIR = `${FileSystem.documentDirectory ?? ''}statuses/`;

export type Status = {
  owner: string;
  name: string;
  at: number;
  kind: 'photo' | 'text';
  text: string;
  color: string;
  uri: string; // on this phone (or online while downloading)
};

export const STATUS_COLORS = ['#FB2C5F', '#7C3AED', '#0EA5E9', '#10B981', '#F59E0B', '#111827'];

/* ---- small UTF-8 + base64url helpers so text fits in the file name ---- */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function utf8(s: string) {
  const out: number[] = [];
  for (const ch of s) {
    let c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else { c = c; out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
  }
  return out;
}
function fromUtf8(b: number[]) {
  let s = ''; let i = 0;
  while (i < b.length) {
    const x = b[i++];
    if (x < 0x80) s += String.fromCodePoint(x);
    else if (x < 0xe0) s += String.fromCodePoint(((x & 31) << 6) | (b[i++] & 63));
    else if (x < 0xf0) s += String.fromCodePoint(((x & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63));
    else s += String.fromCodePoint(((x & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63));
  }
  return s;
}
export function encodeText(s: string) {
  const b = utf8(s); let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '') + (i + 2 < b.length ? B64[n & 63] : '');
  }
  return out;
}
export function decodeText(s: string) {
  const b: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < s.length ? B64.indexOf(s[i + k]) : -1));
    const n = (v[0] << 18) | (v[1] << 12) | ((v[2] < 0 ? 0 : v[2]) << 6) | (v[3] < 0 ? 0 : v[3]);
    b.push((n >> 16) & 255);
    if (v[2] >= 0) b.push((n >> 8) & 255);
    if (v[3] >= 0) b.push(n & 255);
  }
  try { return fromUtf8(b); } catch { return ''; }
}

/** File name: <time>_<p|t>_<colour>_<text>.<jpg|png> */
export function parseName(owner: string, name: string): Omit<Status, 'uri'> | null {
  const m = /^(\d{13})_([pt])_([0-9A-Fa-f]{6})_([A-Za-z0-9_-]*)\.(jpg|png)$/.exec(name);
  if (!m) return null;
  return { owner, name, at: Number(m[1]), kind: m[2] === 'p' ? 'photo' : 'text', color: `#${m[3]}`, text: decodeText(m[4]) };
}

const alive = (s: { at: number }, now = Date.now()) => now - s.at < DAY && s.at <= now + 5 * 60 * 1000;
export const timeLeft = (s: Status) => Math.max(0, DAY - (Date.now() - s.at));
export const hhmm = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// 1×1 transparent PNG: text statuses only need their name to carry the text.
const TINY_PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

async function readIndex(): Promise<Status[]> {
  try { return JSON.parse((await AsyncStorage.getItem(INDEX_KEY)) ?? '[]') as Status[]; } catch { return []; }
}
async function writeIndex(list: Status[]) { await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(list)).catch(() => undefined); }

/** Deletes expired statuses from this phone. */
async function purge(list: Status[]) {
  const keep = list.filter((s) => alive(s));
  for (const s of list) if (!alive(s) && s.uri.startsWith('file:')) await FileSystem.deleteAsync(s.uri, { idempotent: true }).catch(() => undefined);
  if (keep.length !== list.length) await writeIndex(keep);
  return keep;
}

/** Saved statuses on this phone, grouped by person (works offline). */
export async function savedStatuses() {
  return group(await purge(await readIndex()));
}
function group(list: Status[]) {
  const out: Record<string, Status[]> = {};
  for (const s of list.sort((a, b) => a.at - b.at)) (out[s.owner] ??= []).push(s);
  return out;
}

/** Fetch live statuses for these people, save new ones on the phone, drop expired ones. */
export async function refreshStatuses(people: string[]) {
  if (!supabase) return savedStatuses();
  const client = supabase;
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const saved = await purge(await readIndex());
  const byName = new Map(saved.map((s) => [`${s.owner}/${s.name}`, s]));
  const next: Status[] = [];
  const reached = new Set<string>();
  await Promise.all([...new Set(people)].map(async (owner) => {
    const { data, error } = await client.storage.from('avatars').list(`${owner}/status`, { limit: 100 });
    if (error) return; // offline: keep what's saved for this person
    reached.add(owner);
    for (const f of data ?? []) {
      const meta = parseName(owner, f.name);
      if (!meta || !alive(meta)) continue;
      const hit = byName.get(`${owner}/${f.name}`);
      if (hit?.uri.startsWith('file:')) { next.push(hit); continue; }
      if (meta.kind === 'text') { next.push({ ...meta, uri: '' }); continue; }
      const { data: signed } = await client.storage.from('avatars').createSignedUrl(`${owner}/status/${f.name}`, 3600);
      if (!signed?.signedUrl) continue;
      const local = `${DIR}${owner}_${f.name}`;
      const done = await FileSystem.downloadAsync(signed.signedUrl, local).catch(() => null);
      next.push({ ...meta, uri: done?.status === 200 ? done.uri : signed.signedUrl });
    }
  }));
  // People we couldn't reach keep their saved statuses; deleted ones vanish for people we did reach.
  const merged = [...next, ...saved.filter((s) => !reached.has(s.owner))];
  for (const s of saved) if (reached.has(s.owner) && !merged.some((m) => m.owner === s.owner && m.name === s.name) && s.uri.startsWith('file:')) await FileSystem.deleteAsync(s.uri, { idempotent: true }).catch(() => undefined);
  await writeIndex(merged);
  return group(merged);
}

/** Post a status. For a photo pass its file uri; for text pass text and colour. */
export async function postStatus(me: string, input: { photoUri?: string; mime?: string; text?: string; color?: string }) {
  if (!supabase) throw new Error('Not connected');
  const at = Date.now();
  const text = (input.text ?? '').trim().slice(0, 160);
  const color = (input.color ?? STATUS_COLORS[0]).replace('#', '');
  const name = `${at}_${input.photoUri ? 'p' : 't'}_${color}_${encodeText(text)}.${input.photoUri ? 'jpg' : 'png'}`;
  const body = input.photoUri ? await (await fetch(input.photoUri)).arrayBuffer() : new Uint8Array(TINY_PNG).buffer;
  const { error } = await supabase.storage.from('avatars').upload(`${me}/status/${name}`, body, { contentType: input.photoUri ? (input.mime === 'image/png' ? 'image/png' : 'image/jpeg') : 'image/png' });
  if (error) throw error;
  const saved = await readIndex();
  let uri = '';
  if (input.photoUri) {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
    uri = `${DIR}${me}_${name}`;
    await FileSystem.copyAsync({ from: input.photoUri, to: uri }).catch(() => { uri = input.photoUri!; });
  }
  await writeIndex([...saved, { owner: me, name, at, kind: input.photoUri ? 'photo' : 'text', text, color: `#${color}`, uri }]);
}

export async function deleteStatus(me: string, s: Status) {
  await supabase?.storage.from('avatars').remove([`${me}/status/${s.name}`]);
  if (s.uri.startsWith('file:')) await FileSystem.deleteAsync(s.uri, { idempotent: true }).catch(() => undefined);
  await writeIndex((await readIndex()).filter((x) => !(x.owner === s.owner && x.name === s.name)));
}

/** Removes your own expired statuses from the server. */
export async function cleanMyExpired(me: string) {
  const { data } = await supabase?.storage.from('avatars').list(`${me}/status`, { limit: 100 }) ?? { data: null };
  const old = (data ?? []).filter((f) => { const p = parseName(me, f.name); return !p || !alive(p); }).map((f) => `${me}/status/${f.name}`);
  if (old.length) await supabase?.storage.from('avatars').remove(old);
}

export async function seenStatuses(): Promise<Set<string>> {
  try { return new Set(JSON.parse((await AsyncStorage.getItem(SEEN_KEY)) ?? '[]') as string[]); } catch { return new Set(); }
}
export async function markSeen(s: Status) {
  const set = await seenStatuses();
  set.add(`${s.owner}/${s.name}`);
  await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([...set].slice(-500))).catch(() => undefined);
}
