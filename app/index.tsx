import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { fetchFeed, videoUrl, type FeedTab, type FeedVideo } from '../lib/feed';
import { BrandLogo } from '../components/BrandLogo';
import { BottomNav } from '../components/BottomNav';
import { FireHub } from '../components/FireHub';

const PINK = '#fe2c55';
const tabs: { id: FeedTab; title: string }[] = [{ id: 'foryou', title: 'For You' }, { id: 'fire', title: 'Fire' }, { id: 'following', title: 'Following' }, { id: 'trending', title: 'Trending' }, { id: 'nearby', title: 'Nearby' }];

function VideoCard({ item, active, height, userId }: { item: FeedVideo; active: boolean; height: number; userId?: string }) {
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(item.likes_count ?? 0);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<Array<{ id: string; text: string; user_id: string; profiles: { username: string } | null }>>([]);
  const [comment, setComment] = useState('');
  const [following, setFollowing] = useState(false);
  const [muted, setMuted] = useState(false);
  const player = useVideoPlayer(videoUrl(item.bunny_video_id), (p) => { p.loop = true; if (active) p.play(); });
  useEffect(() => { if (active) player.play(); else player.pause(); }, [active, player]);
  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => {
    if (!supabase || !userId) return;
    void supabase.from('follows').select('following_id').eq('follower_id', userId).eq('following_id', item.user_id).maybeSingle()
      .then(({ data }) => setFollowing(Boolean(data)));
    void supabase.from('likes').select('video_id').eq('video_id', item.id).eq('user_id', userId).maybeSingle()
      .then(({ data }) => setLiked(Boolean(data)));
  }, [item.id, item.user_id, userId]);
  const loadComments = async () => {
    if (!supabase) return;
    const { data } = await supabase.from('comments').select('id,text,user_id,profiles(username)').eq('video_id', item.id).order('created_at', { ascending: false }).limit(100);
    setComments(((data ?? []) as unknown as Array<{ id: string; text: string; user_id: string; profiles: Array<{ username: string }> }>).map((row) => ({
      id: row.id,
      text: row.text,
      user_id: row.user_id,
      profiles: row.profiles?.[0] ?? null,
    })));
  };
  const openComments = () => { setCommentsOpen(true); void loadComments(); };
  const postComment = async () => {
    if (!supabase || !userId) { router.push('/auth'); return; }
    const text = comment.trim();
    if (!text) return;
    const { error } = await supabase.from('comments').insert({ video_id: item.id, user_id: userId, text: text.slice(0, 500) });
    if (!error) { setComment(''); void loadComments(); }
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
  const share = async () => {
    if (supabase) void supabase.rpc('record_share', { _video_id: item.id });
    await Share.share({ message: `Watch ${item.caption || 'this Funtok video'} — https://funtok.app/video/${item.id}` });
  };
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
    <Pressable onPress={() => router.push({ pathname: '/profile/[id]', params: { id: item.user_id } })} style={styles.creatorRow}>
      <Text style={styles.creator}>@{item.profiles?.username ?? 'funtok'}</Text>
      {userId !== item.user_id && <Pressable onPress={toggleFollow} style={[styles.followButton, following && styles.followingButton]}><Text style={styles.followText}>{following ? 'Following' : 'Follow'}</Text></Pressable>}
    </Pressable>
    <View style={styles.videoInfo}><Text style={styles.caption}>{item.caption || 'Watch the latest from Funtok Africa'}</Text><Text style={styles.sound}>♫ {item.sound_name || 'Original sound'}</Text></View>
    <Pressable onPress={() => setMuted((v) => !v)} style={styles.mute}><MaterialCommunityIcons name={muted ? 'volume-mute' : 'volume-high'} size={19} color="#fff" /></Pressable>
    <View style={styles.actions}>
      <Pressable onPress={toggleLike} style={styles.action}><MaterialCommunityIcons name={liked ? 'heart' : 'heart-outline'} size={31} color={liked ? PINK : '#fff'} /><Text style={styles.actionLabel}>{likes}</Text></Pressable>
      <Pressable onPress={openComments} style={styles.action}><MaterialCommunityIcons name="comment-processing-outline" size={29} color="#fff" /><Text style={styles.actionLabel}>{item.comments_count ?? comments.length}</Text></Pressable>
      <Pressable onPress={() => router.push({ pathname: '/chat', params: { video: item.bunny_video_id, videoRow: item.id } })} style={styles.action}><MaterialCommunityIcons name="send" size={27} color="#fff" /><Text style={styles.actionLabel}>Chat</Text></Pressable>
      <Pressable onPress={() => void share()} style={styles.action}><MaterialCommunityIcons name="share-outline" size={27} color="#fff" /><Text style={styles.actionLabel}>{item.shares_count ?? 0}</Text></Pressable>
    </View>
    <Modal visible={commentsOpen} transparent animationType="slide" onRequestClose={() => setCommentsOpen(false)}>
      <Pressable style={styles.modalBackdrop} onPress={() => setCommentsOpen(false)} />
      <View style={styles.commentsSheet}>
        <View style={styles.sheetHandle} />
        <Text style={styles.commentsTitle}>{comments.length} comments</Text>
        <FlatList data={comments} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingBottom: 12 }} ListEmptyComponent={<Text style={styles.noComments}>Be the first to comment</Text>} renderItem={({ item: c }) => <View style={styles.commentRow}><Text style={styles.commentName}>@{c.profiles?.username ?? 'funtok'}</Text><Text style={styles.commentText}>{c.text}</Text></View>} />
        {item.allow_comments !== false ? <View style={styles.commentComposer}><TextInput value={comment} onChangeText={setComment} placeholder={userId ? 'Add a comment...' : 'Sign in to comment'} placeholderTextColor="#888" style={styles.commentInput} maxLength={500} /><Pressable onPress={() => void postComment()} style={styles.commentSend}><Text style={{ color: '#fff', fontWeight: '900' }}>Send</Text></Pressable></View> : <Text style={styles.commentsDisabled}>Comments are turned off</Text>}
      </View>
    </Modal>
  </View>;
}

export default function FeedScreen() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const feedPageHeight = height - insets.bottom - 58;
  const [tab, setTab] = useState<FeedTab>('foryou');
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [userId, setUserId] = useState<string>();
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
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

  return <SafeAreaView style={styles.screen} edges={['bottom']}>
    <View pointerEvents="none" style={styles.ambientPink} />
    <View pointerEvents="none" style={styles.ambientPurple} />
    {tab === 'fire' ? <FireHub /> : loading ? <View style={styles.center}><ActivityIndicator color={PINK} /></View> : error ? <View style={styles.center}><Text style={styles.emptyTitle}>Couldn’t load videos</Text><Text style={styles.helper}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.retry}>Try again</Text></Pressable></View> : videos.length === 0 ? <View style={styles.center}><Text style={styles.emptyTitle}>{tab === 'following' && !userId ? 'Sign in to see who you follow' : 'No videos yet'}</Text><Text style={styles.helper}>Be the first to post on the Fun Side.</Text><Pressable style={styles.primaryButton} onPress={() => router.push(userId ? '/upload' : '/auth')}><Text style={styles.buttonText}>{userId ? 'Post a video' : 'Sign in'}</Text></Pressable></View> : <FlatList data={videos.filter((item) => !search.trim() || `${item.caption} ${item.profiles?.username ?? ''}`.toLowerCase().includes(search.toLowerCase()))} keyExtractor={(item) => item.id} pagingEnabled showsVerticalScrollIndicator={false} onMomentumScrollEnd={(event) => setActive(Math.round(event.nativeEvent.contentOffset.y / feedPageHeight))} renderItem={({ item, index }) => <VideoCard item={item} active={index === active} height={feedPageHeight} userId={userId} />} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={PINK} />} />}
    <View pointerEvents="box-none" style={styles.feedHeader}>
      <View style={styles.topbar}><BrandLogo size="small" /><View style={styles.sideSwitch}><Text style={styles.selectedSide}>FUN</Text><Pressable onPress={() => router.replace('/chat')}><Text style={styles.sideLabel}>CHAT</Text></Pressable></View><View style={styles.topActions}><Pressable accessibilityLabel="Search" onPress={() => setSearchOpen((open) => !open)}><MaterialCommunityIcons name="magnify" size={25} color="#fff" /></Pressable><Pressable accessibilityLabel="Create video" onPress={() => router.push('/upload')}><MaterialCommunityIcons name="camera-outline" size={25} color="#fff" /></Pressable></View></View>
      {searchOpen && <TextInput value={search} onChangeText={setSearch} placeholder="Search videos or usernames" placeholderTextColor="#888" style={styles.searchInput} autoCapitalize="none" />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>{tabs.map((t) => <Pressable key={t.id} onPress={() => { setTab(t.id); setActive(0); }} style={styles.tab}>{t.id === 'fire' && <MaterialCommunityIcons name="fire" size={17} color={PINK} style={styles.flame} />}<Text numberOfLines={1} adjustsFontSizeToFit style={[styles.tabText, t.id === tab && styles.tabSelected]}>{t.title}</Text>{t.id === 'trending' && <MaterialCommunityIcons name="fire" size={17} color={PINK} style={styles.flame} />}{t.id === tab && <View style={styles.underline} />}</Pressable>)}</ScrollView>
    </View>
    <BottomNav active="fun" userId={userId} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#050505' }, ambientPink: { position: 'absolute', right: -120, top: 70, width: 280, height: 280, borderRadius: 140, backgroundColor: 'rgba(254,44,85,0.10)' }, ambientPurple: { position: 'absolute', left: -150, bottom: 40, width: 320, height: 320, borderRadius: 160, backgroundColor: 'rgba(135,72,255,0.08)' }, feedHeader: { position: 'absolute', left: 0, right: 0, zIndex: 5, paddingTop: 2, paddingBottom: 8, backgroundColor: 'rgba(8,8,12,0.82)', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(254,44,85,0.16)' }, topbar: { height: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, topActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  brand: { color: '#fff', fontSize: 22, fontWeight: '900', letterSpacing: -1 }, sideSwitch: { flexDirection: 'row', gap: 20, alignItems: 'center' },
  selectedSide: { color: '#fff', fontSize: 14, fontWeight: '800', borderBottomWidth: 2, borderColor: PINK, paddingBottom: 5, textShadowColor: 'rgba(254,44,85,0.95)', textShadowRadius: 12 }, sideLabel: { color: '#aaa', fontSize: 14, fontWeight: '700' }, topAction: { color: '#fff', fontSize: 29 },
  tabs: { height: 42, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', zIndex: 2, paddingHorizontal: 10, flexGrow: 1, minWidth: '100%' }, tab: { flex: 1, height: 38, flexDirection: 'row', gap: 2, justifyContent: 'center', alignItems: 'center', minWidth: 0 }, tabText: { color: '#aaa', fontWeight: '600', fontSize: 12, includeFontPadding: false }, tabSelected: { color: '#fff', textShadowColor: 'rgba(255,255,255,0.45)', textShadowRadius: 7 }, flame: { textShadowColor: 'rgba(254,44,85,0.9)', textShadowRadius: 10 }, underline: { position: 'absolute', bottom: 1, width: 22, height: 2, backgroundColor: '#fff', borderRadius: 2, shadowColor: '#fff', shadowOpacity: 0.75, shadowRadius: 5, elevation: 3 },
  searchInput: { marginHorizontal: 12, marginBottom: 6, height: 38, borderRadius: 19, backgroundColor: '#202020', color: '#fff', paddingHorizontal: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }, emptyTitle: { color: '#fff', fontSize: 22, fontWeight: '800', textAlign: 'center' }, helper: { color: '#aaa', marginTop: 10, textAlign: 'center' }, retry: { color: PINK, fontWeight: '700', marginTop: 20 }, primaryButton: { backgroundColor: PINK, marginTop: 20, paddingHorizontal: 25, paddingVertical: 13, borderRadius: 10 }, buttonText: { color: '#fff', fontWeight: '800' },
  videoCard: { backgroundColor: '#171717', justifyContent: 'flex-end' }, videoShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.12)' },
  videoInfo: { position: 'absolute', bottom: 25, left: 16, right: 84 }, creatorRow: { position: 'absolute', bottom: 135, left: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }, creator: { color: '#fff', fontWeight: '800', fontSize: 16 },
  followButton: { backgroundColor: PINK, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 4 }, followingButton: { backgroundColor: 'rgba(255,255,255,.18)' }, followText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  caption: { color: '#fff', fontSize: 14, lineHeight: 20 }, sound: { color: '#fff', marginTop: 12, fontWeight: '600' }, mute: { position: 'absolute', left: 16, top: 18, backgroundColor: 'rgba(0,0,0,.45)', width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' }, muteText: { fontSize: 16 },
  actions: { position: 'absolute', right: 12, bottom: 30, alignItems: 'center', gap: 18 }, action: { alignItems: 'center', minWidth: 48 }, actionIcon: { color: '#fff', fontSize: 30, fontWeight: '700' }, actionLabel: { color: '#fff', fontSize: 12, fontWeight: '700' },
  bottomNav: { height: 62, borderTopColor: '#242424', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: '#050505' }, navItem: { width: 58, alignItems: 'center', gap: 3 }, navIcon: { color: '#fff', fontSize: 21 }, navText: { color: '#aaa', fontSize: 9 }, navActive: { color: '#fff', fontSize: 9 }, create: { backgroundColor: PINK, width: 48, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, createText: { color: '#fff', fontSize: 27, fontWeight: '500', lineHeight: 30 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)' }, commentsSheet: { height: '60%', backgroundColor: '#151515', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingBottom: 8 }, sheetHandle: { alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#777', marginTop: 10, marginBottom: 8 }, commentsTitle: { color: '#fff', textAlign: 'center', fontWeight: '800', paddingVertical: 8 },
  noComments: { color: '#999', textAlign: 'center', paddingTop: 40 }, commentRow: { paddingVertical: 8 }, commentName: { color: '#aaa', fontSize: 12, marginBottom: 3 }, commentText: { color: '#fff', fontSize: 14 }, commentComposer: { flexDirection: 'row', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#333', paddingTop: 10 }, commentInput: { flex: 1, color: '#fff', backgroundColor: '#292929', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 }, commentSend: { backgroundColor: PINK, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center' }, commentsDisabled: { color: '#aaa', textAlign: 'center', paddingVertical: 12 },
});
