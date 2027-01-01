import { useEffect, useState } from 'react';
import { Share } from 'react-native';
import { router } from 'expo-router';
import { supabase } from './supabase';
import type { FeedVideo } from './feed';
import { isSaved, onSavedChange, toggleSaved } from './saved';
import { noteGlow } from './taste';

/** Like, follow, save and share for one video. Used by feed cards and the full-screen player. */
export function useVideoActions(item: FeedVideo, userId?: string) {
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(item.likes_count ?? 0);
  const [following, setFollowing] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let alive = true;
    void isSaved(item.id).then((v) => { if (alive) setSaved(v); });
    const off = onSavedChange(() => { void isSaved(item.id).then((v) => { if (alive) setSaved(v); }); });
    return () => { alive = false; off(); };
  }, [item.id]);

  useEffect(() => {
    if (!supabase || !userId) return;
    let alive = true;
    void supabase.from('follows').select('following_id').eq('follower_id', userId).eq('following_id', item.user_id).maybeSingle()
      .then(({ data }) => { if (alive) setFollowing(Boolean(data)); });
    void supabase.from('likes').select('video_id').eq('video_id', item.id).eq('user_id', userId).maybeSingle()
      .then(({ data }) => { if (alive) setLiked(Boolean(data)); });
    return () => { alive = false; };
  }, [item.id, item.user_id, userId]);

  const toggleLike = async () => {
    if (!supabase || !userId) { router.push('/auth'); return; }
    const next = !liked;
    setLiked(next); setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    const result = next
      ? await supabase.from('likes').insert({ user_id: userId, video_id: item.id })
      : await supabase.from('likes').delete().eq('user_id', userId).eq('video_id', item.id);
    if (result.error) { setLiked(!next); setLikes((n) => Math.max(0, n + (next ? -1 : 1))); }
    else { void noteGlow(item, next); if (next) void supabase.rpc('recalc_trending', { _video_id: item.id }); }
  };

  const toggleFollow = async () => {
    if (!supabase || !userId) { router.push('/auth'); return; }
    const next = !following;
    setFollowing(next);
    const result = next
      ? await supabase.from('follows').insert({ follower_id: userId, following_id: item.user_id })
      : await supabase.from('follows').delete().eq('follower_id', userId).eq('following_id', item.user_id);
    if (result.error) setFollowing(!next);
  };

  const toggleSave = async () => { setSaved(await toggleSaved(item)); };

  const shareOutside = async () => {
    if (supabase) void supabase.rpc('record_share', { _video_id: item.id });
    await Share.share({ message: `Watch ${item.caption || 'this Streamy video'} — https://funtok-africa.lovable.app/video/${item.id}` });
  };
  const sendInChat = () => router.navigate({ pathname: '/chat', params: { video: item.bunny_video_id, videoRow: item.id } });
  const chatCreator = () => {
    if (!userId) { router.push('/auth'); return; }
    router.navigate({ pathname: '/chat', params: { user: item.user_id } });
  };
  const deleteVideo = async () => {
    if (!supabase || !userId || userId !== item.user_id) return false;
    const { error } = await supabase.from('videos').delete().eq('id', item.id).eq('user_id', userId);
    return !error;
  };
  const openProfile = () => router.push({ pathname: '/profile/[id]', params: { id: item.user_id } });

  return { liked, likes, following, saved, toggleLike, toggleFollow, toggleSave, shareOutside, sendInChat, chatCreator, openProfile, deleteVideo };
}

export function formatCount(n: number | null | undefined) {
  const v = n ?? 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1).replace(/\.0$/, '')}K`;
  return String(v);
}
