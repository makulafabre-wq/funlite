import type { SupabaseClient } from '@supabase/supabase-js';

export async function avatarUrl(
  supabase: SupabaseClient,
  path: string | null | undefined,
): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('avatars/')) {
    const { data } = await supabase.storage
      .from('avatars')
      .createSignedUrl(path.slice('avatars/'.length), 3600);
    return data?.signedUrl ?? null;
  }
  const { data } = await supabase.storage
    .from('avatars')
    .createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
