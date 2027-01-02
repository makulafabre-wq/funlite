import { supabase } from './supabase';
import type { FeedVideo } from './feed';

export type Person = { id: string; username: string; display_name: string | null; avatar_url: string | null; followers_count?: number | null };

const select = '*, profiles(username, display_name, avatar_url)';
/** Characters that would break the search filter. */
const clean = (q: string) => q.replace(/[%,()*\\:"']/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Search Streamy by profile name, @username (the name made from the email when someone joins)
 * or #hashtag. Returns matching people and public videos.
 */
export async function searchStreamy(raw: string): Promise<{ people: Person[]; videos: FeedVideo[] }> {
  if (!supabase) return { people: [], videos: [] };
  const text = raw.trim();
  const isTag = text.startsWith('#');
  const q = clean(text.replace(/^[#@]+/, ''));
  if (!q) return { people: [], videos: [] };
  const tag = q.toLowerCase().replace(/\s+/g, '');

  const peopleQ = isTag
    ? Promise.resolve({ data: [] as Person[], error: null })
    : supabase.from('profiles').select('id, username, display_name, avatar_url, followers_count')
        .or(`display_name.ilike.%${q}%,username.ilike.%${q.replace(/\s+/g, '_')}%,username.ilike.%${q.replace(/\s+/g, '')}%`).limit(20);
  const videosQ = isTag
    ? supabase.from('videos').select(select).eq('visibility', 'public').contains('hashtags', [tag]).order('created_at', { ascending: false }).limit(40)
    : supabase.from('videos').select(select).eq('visibility', 'public').or(`caption.ilike.%${q}%,hashtags.cs.{${tag}}`).order('created_at', { ascending: false }).limit(40);
  const [p, v] = await Promise.all([peopleQ, videosQ]);
  const people = ((p.data ?? []) as Person[]).sort((a, b) => (b.followers_count ?? 0) - (a.followers_count ?? 0));
  const videos = new Map<string, FeedVideo>();
  for (const row of (v.data ?? []) as unknown as FeedVideo[]) videos.set(row.id, row);
  // Also show videos from the people who matched.
  if (people.length) {
    const { data } = await supabase.from('videos').select(select).eq('visibility', 'public').in('user_id', people.slice(0, 10).map((x) => x.id)).order('created_at', { ascending: false }).limit(30);
    for (const row of (data ?? []) as unknown as FeedVideo[]) if (!videos.has(row.id)) videos.set(row.id, row);
  }
  if (p.error && v.error) throw v.error;
  return { people, videos: Array.from(videos.values()) };
}
