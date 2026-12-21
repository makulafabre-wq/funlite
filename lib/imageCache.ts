import type { SupabaseClient } from '@supabase/supabase-js';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Saves private Supabase images on the phone.
 * Supabase gives a new temporary link every time, so the phone can't recognise
 * a picture it already has. Here each picture is saved under its storage path
 * instead, so it loads instantly and still shows offline.
 */
const DIR = `${FileSystem.documentDirectory ?? ''}img/`;
const memory = new Map<string, string>();
const downloading = new Set<string>();

const fileFor = (bucket: string, path: string) =>
  DIR + `${bucket}_${path}`.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-180);

async function save(url: string, file: string, key: string) {
  if (downloading.has(key)) return;
  downloading.add(key);
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
    const part = `${file}.part`;
    const res = await FileSystem.downloadAsync(url, part);
    if (res.status === 200) {
      await FileSystem.moveAsync({ from: part, to: file });
      memory.set(key, file);
    } else {
      await FileSystem.deleteAsync(part, { idempotent: true });
    }
  } catch {
    // Saving is a bonus: the picture still shows from the link.
  } finally {
    downloading.delete(key);
  }
}

/** A saved copy on the phone when there is one, otherwise a fresh link (and save it for next time). */
export async function cachedStorageUrl(
  client: SupabaseClient | null | undefined,
  bucket: string,
  path: string | null | undefined,
  ttl = 3600,
): Promise<string | null> {
  if (!path) return null;
  if (/^(https?|file):/i.test(path)) return path;
  const key = `${bucket}/${path}`;
  const known = memory.get(key);
  if (known) return known;
  const file = fileFor(bucket, path);
  try {
    const info = await FileSystem.getInfoAsync(file);
    if (info.exists && (info.size ?? 0) > 0) {
      memory.set(key, file);
      return file;
    }
  } catch {
    // fall through to the network
  }
  if (!client) return null;
  try {
    const { data } = await client.storage.from(bucket).createSignedUrl(path, ttl);
    const url = data?.signedUrl ?? null;
    if (url) {
      memory.set(key, url); // same link for the rest of this session
      void save(url, file, key);
    }
    return url;
  } catch {
    return null;
  }
}
