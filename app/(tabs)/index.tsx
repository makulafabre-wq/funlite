import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Image, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, View, type TextProps } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { useIsFocused } from '@react-navigation/native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { avatarUrl } from '../../lib/avatar';
import { fetchFeed, videoUrl, type FeedTab, type FeedVideo } from '../../lib/feed';
import { BrandLogo } from '../../components/BrandLogo';
import { useSession } from '../../lib/session';
import { isOffline, offlineVideos, readCache, rememberWatched, writeCache } from '../../lib/offline';
import { FireHub } from '../../components/FireHub';

// Funtok web design tokens (src/styles.css)
const C = {
  bg: '#000000', fg: '#F8F8F8', card: '#0D0D0F', muted: '#151618', secondary: '#1A1B1E',
  mutedFg: '#97989F', primary: '#FB2C5F', accent: '#A37AFF', border: 'rgba(255,255,255,0.10)', overlay: 'rgba(0,0,0,0.55)',
};
const CDN = 'https://vz-e91c29a7-705.b-cdn.net';
const thumb = (id: string) => `${CDN}/${id}/thumbnail.jpg?width=720`;

/** Text that keeps Funtok's own sizes, like the web app, whatever the phone's font setting is. */
function T(props: TextProps) { return <Text allowFontScaling={false} {...props} />; }

function formatCount(n: number | null | undefined) {
  const v = n ?? 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1).replace(/\.0$/, '')}K`;
  return String(v);
}

const tabs: { id: FeedTab; title: string }[] = [{ id: 'foryou', title: 'For You' }, { id: 'fire', title: 'Fire' }, { id: 'following', title: 'Following' }, { id: 'trending', title: 'Trending' }, { id: 'nearby', title: 'Nearby' }];

function Avatar({ path, name, size, ring }: { path: string | null | undefined; name: string; size: number; ring?: boolean }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    if (supabase && path) void avatarUrl(supabase, path).then((u) => { if (alive) setUri(u); }).catch(() => undefined);
    else setUri(null);
    return () => { alive = false; };
  }, [path]);
  return <LinearGradient colors={[C.accent, C.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: ring ? 2 : 0, borderColor: C.fg }}>
    <T style={{ color: '#fff', fontFamily: 'display', fontWeight: '700', fontSize: size * 0.4 }}>{(name || '?').charAt(0).toUpperCase()}</T>
    {uri && !failed && <Image source={{ uri }} onError={() => setFailed(true)} style={StyleSheet.absoluteFill} />}
  </LinearGradient>;
}

function SoundDisc({ path, name }: { path: string | null | undefined; name: string }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <Animated.View style={[styles.disc, { transform: [{ rotate }] }]}><Avatar path={path} name={name} size={26} /></Animated.View>;
}

function Caption({ text }: { text: string }) {
  const parts = text.split(/(#[\p{L}\p{N}_]+)/u);
  return <T numberOfLines={2} style={styles.caption}>{parts.map((p, i) => p.startsWith('#') ? <T key={i} style={styles.hashtag}>{p}</T> : p)}</T>;
}

function VideoCard({ item, active, height, userId, muted, onToggleMute }: { item: FeedVideo; active: boolean; height: number; userId?: string; muted: boolean; onToggleMute: () => void }) {
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(item.likes_count ?? 0);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<Array<{ id: string; text: string; user_id: string; profiles: { username: string } | null }>>([]);
  const [comment, setComment] = useState('');
  const [following, setFollowing] = useState(false);
  const [firstFrame, setFirstFrame] = useState(false);
  const player = useVideoPlayer({ uri: videoUrl(item.bunny_video_id), useCaching: true }, (p) => { p.loop = true; if (active) p.play(); });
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
    setComments(((data ?? []) as unknown as Array<{ id: string; text: string; user_id: string; profiles: Array<{ username: string }> | { username: string } | null }>).map((row) => ({
      id: row.id,
      text: row.text,
      user_id: row.user_id,
      profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles,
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
    await Share.share({ message: `Watch ${item.caption || 'this Funtok video'} — https://funtok-africa.lovable.app/video/${item.id}` });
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
  const username = item.profiles?.username ?? 'funtok';
  const avatarPath = item.profiles?.avatar_url;
  const soundName = item.sound_name && item.sound_name !== 'Original sound' ? item.sound_name : `original sound · ${username}`;
  const openProfile = () => router.push({ pathname: '/profile/[id]', params: { id: item.user_id } });

  return <View style={[styles.videoCard, { height }]}>
    <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} onFirstFrameRender={() => setFirstFrame(true)} />
    {!firstFrame && <Image source={{ uri: thumb(item.bunny_video_id) }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
    {!firstFrame && active && <View pointerEvents="none" style={styles.loader}><ActivityIndicator color={C.fg} /></View>}
    <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.8)']} locations={[0.55, 1]} style={StyleSheet.absoluteFill} />

    <Pressable onPress={onToggleMute} accessibilityLabel={muted ? 'Unmute' : 'Mute'} style={[styles.roundButton, { top: 104 }]}>
      <Feather name={muted ? 'volume-x' : 'volume-2'} size={16} color={C.fg} />
    </Pressable>
    <Pressable onPress={() => void share()} accessibilityLabel="Video options" style={[styles.roundButton, { top: 148 }]}>
      <Feather name="more-horizontal" size={18} color={C.fg} />
    </Pressable>

    <View style={styles.actions}>
      <View style={styles.avatarWrap}>
        <Pressable onPress={openProfile} accessibilityLabel={`View ${username} profile`}><Avatar path={avatarPath} name={username} size={46} ring /></Pressable>
        {userId !== item.user_id && !following && <Pressable onPress={() => void toggleFollow()} accessibilityLabel={`Follow ${username}`} style={styles.followPlus}><Feather name="plus" size={14} color="#fff" /></Pressable>}
      </View>
      <Pressable onPress={() => void toggleLike()} style={styles.action} accessibilityLabel="Like">
        {liked ? <MaterialCommunityIcons name="heart" size={32} color={C.primary} /> : <Feather name="heart" size={30} color={C.fg} />}
        <T style={styles.actionLabel}>{formatCount(likes)}</T>
      </Pressable>
      <Pressable onPress={openComments} style={styles.action} accessibilityLabel="Comments">
        <Feather name="message-circle" size={30} color={C.fg} />
        <T style={styles.actionLabel}>{formatCount(item.comments_count)}</T>
      </Pressable>
      <Pressable onPress={() => void share()} style={styles.action} accessibilityLabel="Share">
        <Feather name="share-2" size={26} color={C.fg} />
        <T style={styles.actionLabel}>{formatCount(item.shares_count)}</T>
      </Pressable>
      <Pressable onPress={() => router.navigate({ pathname: '/chat', params: { video: item.bunny_video_id, videoRow: item.id } })} style={styles.action} accessibilityLabel="Send to chat">
        <Feather name="send" size={26} color={C.fg} />
        <T style={styles.actionLabel}>Chat</T>
      </Pressable>
      <SoundDisc path={avatarPath} name={username} />
    </View>

    <View style={styles.info}>
      <Pressable onPress={openProfile}><T style={styles.creator}>@{username}</T></Pressable>
      {!!item.caption && <Caption text={item.caption} />}
      <View style={styles.soundRow}>
        <Feather name="music" size={13} color={C.fg} />
        <T numberOfLines={1} style={styles.sound}>{soundName}{item.location ? ` · ${item.location}` : ''}</T>
      </View>
    </View>

    <Modal visible={commentsOpen} transparent animationType="slide" onRequestClose={() => setCommentsOpen(false)}>
      <Pressable style={styles.modalBackdrop} onPress={() => setCommentsOpen(false)} />
      <View style={styles.commentsSheet}>
        <View style={styles.sheetHandle} />
        <T style={styles.commentsTitle}>{comments.length} comments</T>
        <FlatList data={comments} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingBottom: 12 }} ListEmptyComponent={<T style={styles.noComments}>Be the first to comment</T>} renderItem={({ item: c }) => <View style={styles.commentRow}><T style={styles.commentName}>@{c.profiles?.username ?? 'funtok'}</T><T style={styles.commentText}>{c.text}</T></View>} />
        {item.allow_comments !== false ? <View style={styles.commentComposer}><TextInput allowFontScaling={false} value={comment} onChangeText={setComment} placeholder={userId ? 'Add a comment...' : 'Sign in to comment'} placeholderTextColor={C.mutedFg} style={styles.commentInput} maxLength={500} /><Pressable onPress={() => void postComment()} style={styles.commentSend}><T style={styles.commentSendText}>Send</T></Pressable></View> : <T style={styles.commentsDisabled}>Comments are turned off</T>}
      </View>
    </Modal>
  </View>;
}

export default function FeedScreen() {
  // Each video fills exactly the space between the top of the screen and the bottom bar,
  // measured on the phone itself, so pages never drift or show half a video.
  const [feedPageHeight, setFeedPageHeight] = useState(0);
  const focused = useIsFocused();
  const { userId: sessionUser } = useSession();
  const [tab, setTab] = useState<FeedTab>('foryou');
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [userId, setUserId] = useState<string>();
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [muted, setMuted] = useState(false);
  const [offline, setOffline] = useState(false);
  const activeRef = useRef(0);
  activeRef.current = active;
  const load = useCallback(async () => {
    setError('');
    if (tab === 'fire') { setLoading(false); return; }
    const { data } = await supabase?.auth.getSession() ?? { data: { session: null } };
    const uid = data.session?.user.id;
    setUserId(uid);
    const cacheKey = `feed:${tab}:${uid ?? 'guest'}`;
    // Show the last list straight away, then swap in fresh videos.
    const saved = await readCache<FeedVideo[]>(cacheKey);
    if (saved?.length) { setVideos(saved); setLoading(false); } else setLoading(true);
    try {
      const fresh = await fetchFeed(tab, uid);
      setOffline(false);
      writeCache(cacheKey, fresh.slice(0, 20));
      setVideos((current) => {
        // Don't yank the video you're watching: if you've scrolled, add new ones after.
        if (activeRef.current > 0 && current.length) return [...current, ...fresh.filter((item) => !current.some((c) => c.id === item.id))];
        return fresh;
      });
    } catch (e) {
      if (isOffline(e)) {
        // No internet: show only the last 10 videos you watched (they play from the phone).
        const kept = await offlineVideos();
        setOffline(true);
        if (kept.length) { setVideos(kept); setActive(0); }
        else if (!saved?.length) setError('You’re offline. Videos you watch will be saved here for next time.');
      } else if (!saved?.length) setError('Check your internet, then pull down to try again.');
    } finally { setLoading(false); }
  }, [tab, sessionUser]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!supabase || !videos[active]) return;
    void rememberWatched(videos[active]);
    if (!offline) void supabase.rpc('record_view', { _video_id: videos[active].id, _watch_duration: 1, _watched_percent: 0 });
  }, [active, videos, offline]);
  const shown = videos.filter((item) => !search.trim() || `${item.caption} ${item.profiles?.username ?? ''}`.toLowerCase().includes(search.toLowerCase()));

  return <SafeAreaView style={styles.screen} edges={['top']}>
    <View style={{ flex: 1 }} onLayout={(event) => { const h = Math.round(event.nativeEvent.layout.height); if (h > 0 && h !== feedPageHeight) setFeedPageHeight(h); }}>
      {tab === 'fire' ? <View style={{ flex: 1, paddingTop: 92 }}><FireHub userId={userId} /></View>
        : loading || feedPageHeight === 0 ? <View style={styles.center}><ActivityIndicator color={C.primary} /></View>
        : error ? <View style={styles.center}><T style={styles.emptyTitle}>{offline ? 'No internet' : 'Couldn’t load videos'}</T><T style={styles.helper}>{error}</T><Pressable onPress={() => void load()}><T style={styles.retry}>Try again</T></Pressable></View>
        : shown.length === 0 ? <View style={styles.center}><T style={styles.emptyTitle}>{tab === 'following' && !userId ? 'Sign in to see who you follow' : 'No videos yet'}</T><T style={styles.helper}>Be the first to post on the Fun Side.</T><Pressable style={styles.primaryButton} onPress={() => router.push(userId ? '/upload' : '/auth')}><T style={styles.buttonText}>{userId ? 'Post a video' : 'Sign in'}</T></Pressable></View>
        : <FlatList data={shown} keyExtractor={(item) => item.id} pagingEnabled showsVerticalScrollIndicator={false} windowSize={3} initialNumToRender={2} maxToRenderPerBatch={2}
            getItemLayout={(_, index) => ({ length: feedPageHeight, offset: feedPageHeight * index, index })}
            onMomentumScrollEnd={(event) => setActive(Math.round(event.nativeEvent.contentOffset.y / feedPageHeight))}
            renderItem={({ item, index }) => <VideoCard item={item} active={focused && index === active} height={feedPageHeight} userId={userId} muted={muted} onToggleMute={() => setMuted((m) => !m)} />}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={C.primary} />} />}

      {offline && tab !== 'fire' && videos.length > 0 && <View pointerEvents="none" style={styles.offlinePill}><T style={styles.offlineText}>Offline · your last {videos.length} videos</T></View>}
      <LinearGradient pointerEvents="box-none" colors={['rgba(0,0,0,0.75)', 'rgba(0,0,0,0.35)', 'transparent']} style={styles.feedHeader}>
        <View style={styles.topbar}>
          <BrandLogo size="small" />
          <View style={styles.sideSwitch}>
            <View><T style={styles.selectedSide}>FUN</T><View style={styles.sideUnderline} /></View>
            <Pressable onPress={() => router.navigate('/chat')} hitSlop={8}><T style={styles.sideLabel}>CHAT</T></Pressable>
          </View>
          <View style={styles.topActions}>
            <Pressable accessibilityLabel="Search" hitSlop={8} onPress={() => setSearchOpen((open) => !open)}><Feather name="search" size={21} color={C.fg} /></Pressable>
            <Pressable accessibilityLabel="Create video" hitSlop={8} onPress={() => router.push('/upload')}><Feather name="camera" size={21} color={C.fg} /></Pressable>
          </View>
        </View>
        {searchOpen && <TextInput allowFontScaling={false} value={search} onChangeText={setSearch} placeholder="Search videos or usernames" placeholderTextColor={C.mutedFg} style={styles.searchInput} autoCapitalize="none" autoFocus />}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {tabs.map((t) => <Pressable key={t.id} onPress={() => { setTab(t.id); setActive(0); }} style={styles.tab}>
            <View style={styles.tabInner}>
              {t.id === 'fire' && <MaterialCommunityIcons name="fire" size={14} color={C.primary} />}
              <T numberOfLines={1} style={[styles.tabText, t.id === tab && styles.tabSelected]}>{t.title}</T>
              {t.id === 'trending' && <MaterialCommunityIcons name="fire" size={14} color={C.primary} />}
            </View>
            {t.id === tab && <View style={styles.underline} />}
          </Pressable>)}
        </ScrollView>
      </LinearGradient>
    </View>
  </SafeAreaView>;
}

const shadow = { textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 } as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  feedHeader: { position: 'absolute', left: 0, right: 0, top: 0, zIndex: 5, paddingBottom: 14 },
  topbar: { height: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  sideSwitch: { flexDirection: 'row', gap: 18, alignItems: 'center' },
  selectedSide: { fontFamily: 'display', color: C.fg, fontSize: 14, fontWeight: '700', letterSpacing: 0.5, ...shadow },
  sideUnderline: { marginTop: 3, height: 2, borderRadius: 1, backgroundColor: C.primary },
  sideLabel: { fontFamily: 'display', color: C.mutedFg, fontSize: 14, fontWeight: '600', letterSpacing: 0.5, marginBottom: 5 },
  tabs: { flexGrow: 1, justifyContent: 'space-around', paddingHorizontal: 6 },
  tab: { height: 34, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  tabInner: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tabText: { color: C.mutedFg, fontSize: 14, fontWeight: '600', ...shadow },
  tabSelected: { color: C.fg, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 2, width: 20, height: 2, borderRadius: 1, backgroundColor: C.fg },
  searchInput: { marginHorizontal: 12, marginBottom: 4, height: 38, borderRadius: 19, backgroundColor: C.secondary, color: C.fg, paddingHorizontal: 14, fontSize: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyTitle: { fontFamily: 'display', color: C.fg, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  helper: { color: C.mutedFg, marginTop: 8, textAlign: 'center', fontSize: 14 },
  retry: { color: C.primary, fontWeight: '700', marginTop: 18, fontSize: 14 },
  primaryButton: { backgroundColor: C.primary, marginTop: 18, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  videoCard: { backgroundColor: C.bg, overflow: 'hidden' },
  loader: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  roundButton: { position: 'absolute', left: 12, width: 34, height: 34, borderRadius: 17, backgroundColor: C.overlay, alignItems: 'center', justifyContent: 'center' },
  actions: { position: 'absolute', right: 8, bottom: 22, alignItems: 'center', gap: 18 },
  avatarWrap: { marginBottom: 6, alignItems: 'center' },
  followPlus: { position: 'absolute', bottom: -10, width: 22, height: 22, borderRadius: 11, backgroundColor: C.primary, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  action: { alignItems: 'center', gap: 3, minWidth: 48 },
  actionLabel: { color: C.fg, fontSize: 12, fontWeight: '600', ...shadow },
  disc: { marginTop: 4, width: 44, height: 44, borderRadius: 22, borderWidth: 4, borderColor: C.secondary, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  info: { position: 'absolute', left: 12, right: 80, bottom: 22, gap: 6 },
  creator: { color: C.fg, fontWeight: '700', fontSize: 15, ...shadow },
  caption: { color: C.fg, fontSize: 14, lineHeight: 19, ...shadow },
  hashtag: { fontWeight: '700' },
  soundRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sound: { flex: 1, color: C.fg, fontSize: 12, ...shadow },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)' },
  commentsSheet: { height: '60%', backgroundColor: C.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 16, paddingBottom: 8, borderTopWidth: 1, borderColor: C.border },
  sheetHandle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.secondary, marginTop: 10, marginBottom: 6 },
  commentsTitle: { color: C.fg, textAlign: 'center', fontWeight: '700', fontSize: 14, paddingVertical: 8 },
  noComments: { color: C.mutedFg, textAlign: 'center', paddingTop: 40, fontSize: 14 },
  commentRow: { paddingVertical: 8 },
  commentName: { color: C.mutedFg, fontSize: 12, marginBottom: 3 },
  commentText: { color: C.fg, fontSize: 14 },
  commentComposer: { flexDirection: 'row', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingTop: 10 },
  commentInput: { flex: 1, color: C.fg, backgroundColor: C.secondary, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  commentSend: { backgroundColor: C.primary, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center' },
  commentSendText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  commentsDisabled: { color: C.mutedFg, textAlign: 'center', paddingVertical: 12, fontSize: 14 },
  offlinePill: { position: 'absolute', top: 96, alignSelf: 'center', zIndex: 5, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  offlineText: { color: '#F8F8F8', fontSize: 12, fontWeight: '600' },
});
