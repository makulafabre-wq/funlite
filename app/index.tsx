import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { fetchFeed, videoUrl, type FeedTab, type FeedVideo } from '../lib/feed';

const PINK = '#fe2c55';
const tabs: { id: FeedTab; title: string }[] = [{ id: 'foryou', title: 'For You' }, { id: 'following', title: 'Following' }, { id: 'trending', title: '🔥 Trending' }, { id: 'nearby', title: 'Nearby' }];

function VideoCard({ item, active, height, userId }: { item: FeedVideo; active: boolean; height: number; userId?: string }) {
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(item.likes_count ?? 0);
  const player = useVideoPlayer(videoUrl(item.bunny_video_id), (p) => { p.loop = true; if (active) p.play(); });
  useEffect(() => { if (active) player.play(); else player.pause(); }, [active, player]);
  const toggleLike = async () => {
    if (!supabase || !userId) { router.push('/auth'); return; }
    const next = !liked;
    setLiked(next); setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    const result = next
      ? await supabase.from('likes').insert({ user_id: userId, video_id: item.id })
      : await supabase.from('likes').delete().eq('user_id', userId).eq('video_id', item.id);
    if (result.error) { setLiked(!next); setLikes((n) => Math.max(0, n + (next ? -1 : 1))); }
    else if (next) void supabase.rpc('recalc_trending', { _video_id: item.id });
  };
  return <View style={[styles.videoCard, { height }]}>
    <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    <View pointerEvents="none" style={styles.videoShade} />
    <View style={styles.videoInfo}><Text style={styles.creator}>@{item.profiles?.username ?? 'funtok'}</Text><Text style={styles.caption}>{item.caption || 'Watch the latest from Funtok Africa'}</Text><Text style={styles.sound}>♫ {item.sound_name || 'Original sound'}</Text></View>
    <View style={styles.actions}>
      <Pressable onPress={toggleLike} style={styles.action}><Text style={[styles.actionIcon, liked && { color: PINK }]}>{liked ? '♥' : '♡'}</Text><Text style={styles.actionLabel}>{likes}</Text></Pressable>
      <Pressable onPress={() => router.push({ pathname: '/chat', params: { video: item.id } })} style={styles.action}><Text style={styles.actionIcon}>◯</Text><Text style={styles.actionLabel}>Chat</Text></Pressable>
      <Pressable onPress={() => { if (supabase) void supabase.rpc('record_share', { _video_id: item.id }); }} style={styles.action}><Text style={styles.actionIcon}>↗</Text><Text style={styles.actionLabel}>Share</Text></Pressable>
    </View>
  </View>;
}

export default function FeedScreen() {
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<FeedTab>('foryou');
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [userId, setUserId] = useState<string>();
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await supabase?.auth.getSession() ?? { data: { session: null } };
      setUserId(data.session?.user.id);
      setVideos(await fetchFeed(tab, data.session?.user.id));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load videos.'); }
    finally { setLoading(false); }
  }, [tab]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!supabase || !videos[active]) return;
    void supabase.rpc('record_view', { _video_id: videos[active].id, _watch_duration: 1, _watched_percent: 0 });
  }, [active, videos]);

  return <SafeAreaView style={styles.screen} edges={['top']}>
    <View style={styles.topbar}><Text style={styles.brand}>funtok</Text><View style={styles.sideSwitch}><Text style={styles.selectedSide}>FUN</Text><Pressable onPress={() => router.push('/chat')}><Text style={styles.sideLabel}>CHAT</Text></Pressable></View><Pressable onPress={() => router.push('/upload')}><Text style={styles.topAction}>＋</Text></Pressable></View>
    <View style={styles.tabs}>{tabs.map((t) => <Pressable key={t.id} onPress={() => { setTab(t.id); setActive(0); }} style={styles.tab}><Text style={[styles.tabText, t.id === tab && styles.tabSelected]}>{t.title}</Text>{t.id === tab && <View style={styles.underline} />}</Pressable>)}</View>
    {loading ? <View style={styles.center}><ActivityIndicator color={PINK} /></View> : error ? <View style={styles.center}><Text style={styles.emptyTitle}>Couldn’t load videos</Text><Text style={styles.helper}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.retry}>Try again</Text></Pressable></View> : videos.length === 0 ? <View style={styles.center}><Text style={styles.emptyTitle}>{tab === 'following' && !userId ? 'Sign in to see who you follow' : 'No videos yet'}</Text><Text style={styles.helper}>Be the first to post on the Fun Side.</Text><Pressable style={styles.primaryButton} onPress={() => router.push(userId ? '/upload' : '/auth')}><Text style={styles.buttonText}>{userId ? 'Post a video' : 'Sign in'}</Text></Pressable></View> : <FlatList data={videos} keyExtractor={(item) => item.id} pagingEnabled showsVerticalScrollIndicator={false} onMomentumScrollEnd={(event) => setActive(Math.round(event.nativeEvent.contentOffset.y / height))} renderItem={({ item, index }) => <VideoCard item={item} active={index === active} height={height - 110} userId={userId} />} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={PINK} />} />}
    <View style={styles.bottomNav}><Pressable style={styles.navItem}><Text style={styles.navIcon}>▣</Text><Text style={styles.navActive}>Fun</Text></Pressable><Pressable style={styles.navItem} onPress={() => router.push('/chat')}><Text style={styles.navIcon}>◉</Text><Text style={styles.navText}>Chat</Text></Pressable><Pressable style={styles.create} onPress={() => router.push('/upload')}><Text style={styles.createText}>＋</Text></Pressable><Pressable style={styles.navItem} onPress={() => router.push('/auth')}><Text style={styles.navIcon}>☺</Text><Text style={styles.navText}>Profile</Text></Pressable></View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#050505' }, topbar: { height: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, brand: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: -1 }, sideSwitch: { flexDirection: 'row', gap: 20, alignItems: 'center' }, selectedSide: { color: '#fff', fontSize: 14, fontWeight: '800', borderBottomWidth: 2, borderColor: PINK, paddingBottom: 5 }, sideLabel: { color: '#aaa', fontSize: 14, fontWeight: '700' }, topAction: { color: '#fff', fontSize: 29 }, tabs: { height: 42, flexDirection: 'row', justifyContent: 'center', gap: 20, alignItems: 'center', zIndex: 2 }, tab: { height: 38, justifyContent: 'center', alignItems: 'center' }, tabText: { color: '#aaa', fontWeight: '600', fontSize: 13 }, tabSelected: { color: '#fff' }, underline: { position: 'absolute', bottom: 1, width: 22, height: 2, backgroundColor: '#fff', borderRadius: 2 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }, emptyTitle: { color: '#fff', fontSize: 22, fontWeight: '800', textAlign: 'center' }, helper: { color: '#aaa', marginTop: 10, textAlign: 'center' }, retry: { color: PINK, fontWeight: '700', marginTop: 20 }, primaryButton: { backgroundColor: PINK, marginTop: 20, paddingHorizontal: 25, paddingVertical: 13, borderRadius: 10 }, buttonText: { color: '#fff', fontWeight: '800' }, videoCard: { backgroundColor: '#171717', justifyContent: 'flex-end' }, videoShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.12)' }, videoInfo: { position: 'absolute', bottom: 25, left: 16, right: 84 }, creator: { color: '#fff', fontWeight: '800', fontSize: 16, marginBottom: 8 }, caption: { color: '#fff', fontSize: 14, lineHeight: 20 }, sound: { color: '#fff', marginTop: 12, fontWeight: '600' }, actions: { position: 'absolute', right: 12, bottom: 30, alignItems: 'center', gap: 22 }, action: { alignItems: 'center', minWidth: 48 }, actionIcon: { color: '#fff', fontSize: 32, fontWeight: '700' }, actionLabel: { color: '#fff', fontSize: 12, fontWeight: '700' }, bottomNav: { height: 62, borderTopColor: '#242424', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: '#050505' }, navItem: { width: 70, alignItems: 'center', gap: 3 }, navIcon: { color: '#fff', fontSize: 21 }, navText: { color: '#aaa', fontSize: 10 }, navActive: { color: '#fff', fontSize: 10 }, create: { backgroundColor: PINK, width: 48, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, createText: { color: '#fff', fontSize: 27, fontWeight: '500', lineHeight: 30 } });
