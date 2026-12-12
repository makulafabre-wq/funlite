import { supabase } from './supabase';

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
  let query = supabase.from('videos').select(select).eq('visibility', 'public');
  if (tab === 'trending') query = query.order('trending_score', { ascending: false });
  else if (tab === 'nearby') query = query.ilike('location', '%kampala%').order('created_at', { ascending: false });
  else query = query.order('trending_score', { ascending: false });
  const { data, error } = await query.limit(40);
  if (error) throw error;
  return (data ?? []) as unknown as FeedVideo[];
}
