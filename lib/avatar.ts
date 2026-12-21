import type { SupabaseClient } from '@supabase/supabase-js';
import { cachedStorageUrl } from './imageCache';

/** Profile photo link. Saved on the phone after the first load, so it shows instantly and offline. */
export async function avatarUrl(
  supabase: SupabaseClient,
  path: string | null | undefined,
): Promise<string | null> {
  if (!path) return null;
  if (/^(https?|file):/i.test(path)) return path;
  const clean = path.startsWith('avatars/') ? path.slice('avatars/'.length) : path;
  return cachedStorageUrl(supabase, 'avatars', clean, 3600);
}
