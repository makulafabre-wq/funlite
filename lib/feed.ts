import { supabase } from './supabase';
import { hiddenIds, rankVibes } from './taste';

export type FeedTab = 'foryou' | 'fire' | 'following' | 'trending' | 'nearby';
export type FeedVideo = {
  id: string;
  user_id: string;
  bunny_video_id: string;
  bunny_cdn_url: string;
  caption: string;
  likes_count: number;
  comments_count: number;
  shares_count: number;
  views_count: number;
  sound_name: string | null;
  location: string | null;
  allow_comments: boolean;
  allow_duet: boolean;
  hashtags: string[] | null;
  trending_score?: number;
  completion_rate?: number;
  created_at?: string;
  boost_until?: string | null;
  profiles: { username: string; display_name: string | null; avatar_url: string | null } | null;
};

const select = '*, profiles(username, display_name, avatar_url)';

export function videoUrl(id: string) {
  return `https://vz-e91c29a7-705.b-cdn.net/${id}/playlist.m3u8`;
}

export async function fetchFeed(tab: FeedTab, userId?: string): Promise<FeedVideo[]> {
  if (tab === 'fire') return [];
  if (!supabase) throw new Error('Configure the Supabase URL and public anon/publishable key in the build environment.');
  if (tab === 'following') {
    if (!userId) return [];
    const { data: follows, error: followError } = await supabase.from('follows').select('following_id').eq('follower_id', userId);
    if (followError) throw followError;
    const ids = (follows ?? []).map((row) => row.following_id);
    if (!ids.length) return [];
    const { data, error } = await supabase.from('videos').select(select).eq('visibility', 'public').in('user_id', ids).order('created_at', { ascending: false }).limit(40);
    if (error) throw error;
    return (data ?? []) as unknown as FeedVideo[];
  }
  if (tab === 'foryou') return fetchVibes(userId);
  let query = supabase.from('videos').select(select).eq('visibility', 'public');
  if (tab === 'trending') query = query.order('trending_score', { ascending: false });
  else query = query.ilike('location', '%kampala%').order('created_at', { ascending: false });
  const { data, error } = await query.limit(40);
  if (error) throw error;
  const hidden = await hiddenIds();
  return ((data ?? []) as unknown as FeedVideo[]).filter((v) => !hidden.has(v.id));
}

/** Vibes: a mix of top, brand-new and crew videos, ordered for this viewer. */
async function fetchVibes(userId?: string): Promise<FeedVideo[]> {
  if (!supabase) return [];
  const crewIds = new Set<string>();
  if (userId) {
    const { data } = await supabase.from('follows').select('following_id').eq('follower_id', userId);
    (data ?? []).forEach((r) => crewIds.add(r.following_id as string));
  }
  const [top, fresh, crew] = await Promise.all([
    supabase.from('videos').select(select).eq('visibility', 'public').order('trending_score', { ascending: false }).limit(60),
    supabase.from('videos').select(select).eq('visibility', 'public').order('created_at', { ascending: false }).limit(40),
    crewIds.size
      ? supabase.from('videos').select(select).eq('visibility', 'public').in('user_id', Array.from(crewIds).slice(0, 200)).order('created_at', { ascending: false }).limit(20)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (top.error) throw top.error;
  const all = new Map<string, FeedVideo>();
  for (const v of [...(top.data ?? []), ...(fresh.data ?? []), ...(crew.data ?? [])] as unknown as FeedVideo[]) all.set(v.id, v);
  return rankVibes(Array.from(all.values()), crewIds);
}

/** Every video that uses a sound. "Original sound" is per creator. */
export async function fetchSound(name: string, creatorId?: string): Promise<FeedVideo[]> {
  if (!supabase) return [];
  let q = supabase.from('videos').select(select).eq('visibility', 'public');
  q = creatorId ? q.eq('user_id', creatorId).or('sound_name.is.null,sound_name.eq."Original sound"') : q.eq('sound_name', name);
  const { data, error } = await q.order('views_count', { ascending: false }).limit(60);
  if (error) throw error;
  return (data ?? []) as unknown as FeedVideo[];
}
