import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, View, type TextProps, type ViewToken } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { useIsFocused } from '@react-navigation/native';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { Feather } from '@expo/vector-icons';
import { FlameIcon } from '../../components/ColorIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { coverUrl } from '../../lib/videoSource';
import { fetchFeed, videoUrl, type FeedTab, type FeedVideo } from '../../lib/feed';
import { BrandLogo } from '../../components/BrandLogo';
import { useSession, getSessionSafe } from '../../lib/session';
import { isOffline, offlineVideos, readCache, rememberWatched, writeCache } from '../../lib/offline';
import { FireHub } from '../../components/FireHub';
import { ActionRow, CommentsSheet, P as C, PostInfo, openSound, soundOf } from '../../components/VideoPost';
import { recordWatch } from '../../lib/watch';
import { useVideoActions } from '../../lib/videoActions';
import { onSavedChange, savedVideos } from '../../lib/saved';
import { setFeedSession } from '../../lib/feedSession';
import { CometLoader } from '../../components/CometLoader';
import { ProgressLine } from '../../components/ProgressLine';
import { usePlayback } from '../../lib/playback';
import { SkeletonCard } from '../../components/SkeletonCard';
import { toast } from '../../lib/download';
import { VideoOptions } from '../../components/VideoOptions';
import { SearchResults } from '../../components/SearchResults';

/** Height of the comet that shows when you pull past the last video. */
const FOOTER = 110;

/** Space around and between cards. Each card fills the screen between the top tabs and the bottom bar. */
const GAP = 12;

const thumb = (id: string) => coverUrl(id, 720);
function T(props: TextProps) { return <Text allowFontScaling={false} {...props} />; }

type Tab = FeedTab | 'saved';
const tabs: { id: Tab; title: string }[] = [
  { id: 'foryou', title: 'Vibes' }, { id: 'following', title: 'Following' }, { id: 'nearby', title: 'Nearby' },
  { id: 'fire', title: 'Fire' }, { id: 'trending', title: 'Hot' }, { id: 'saved', title: 'Kept' },
];

/** Plays only while this card is the most visible one. Sound starts off; tap the speaker to turn it on. */
function CardVideo({ id, muted, onReady, onError, playerRef, onPlayer }: { id: string; muted: boolean; onReady: () => void; onError: () => void; playerRef: { current: VideoPlayer | null }; onPlayer: (p: VideoPlayer | null) => void }) {
  const player = useVideoPlayer({ uri: videoUrl(id), useCaching: true }, (p) => { p.loop = true; p.muted = true; p.play(); });
  useEffect(() => { playerRef.current = player; onPlayer(player); return () => { playerRef.current = null; onPlayer(null); }; }, [player]);
  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => { if (status === 'error') onError(); });
    return () => sub.remove();
  }, [player]);
  // pointerEvents none: on Samsung the video surface swallowed taps, so the card never opened full screen.
  // textureView: draws inside the rounded card on every phone (the default surface can hide behind it).
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} surfaceType="textureView" onFirstFrameRender={onReady} />
  </View>;
}

function PostCard({ item, active, cardHeight, userId, muted, onToggleMute, onOpen, onHide }: { item: FeedVideo; active: boolean; cardHeight: number; userId?: string; muted: boolean; onToggleMute: () => void; onOpen: () => void; onHide: () => void }) {
  const a = useVideoActions(item, userId);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { if (!active) setReady(false); }, [active]);
  // Count a real view: how long this card played and how much of the video that was.
  const playerRef = useRef<VideoPlayer | null>(null);
  const [player, setPlayer] = useState<VideoPlayer | null>(null);
  const { progress, buffering } = usePlayback(player);
  const duration = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!active) return;
    const started = Date.now();
    return () => {
      try { duration.current = playerRef.current?.duration || duration.current; } catch { /* player closed */ }
      recordWatch(item, (Date.now() - started) / 1000, duration.current);
    };
  }, [active, item.id]);
  const sound = soundOf(item).label;
  const [broken, setBroken] = useState(false);
  // A video that can't play is skipped: the card says so for a moment, then leaves the feed.
  useEffect(() => { if (!broken) return; const t = setTimeout(onHide, 1800); return () => clearTimeout(t); }, [broken]);
  return <View style={[styles.card, { height: cardHeight }]}>
    <Pressable onPress={onOpen} onLongPress={() => setOptionsOpen(true)} delayLongPress={350} style={styles.media} accessibilityLabel="Watch full screen. Long press for options">
      <Image source={{ uri: thumb(item.bunny_video_id) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      {active && !broken && <CardVideo id={item.bunny_video_id} muted={muted} onError={() => setBroken(true)} playerRef={playerRef} onPlayer={setPlayer} onReady={() => { setReady(true); try { duration.current = playerRef.current?.duration || undefined; } catch { /* player closed */ } }} />}
      {active && !broken && (!ready || buffering) && <View pointerEvents="none" style={styles.loader}><CometLoader size={46} /></View>}
      {broken && <View pointerEvents="none" style={styles.brokenBox}><Feather name="film" size={26} color={C.muted} /><T style={styles.brokenText}>This video isn’t available</T><T style={styles.helperSmall}>Skipping to the next one…</T></View>}
      {active && <ProgressLine progress={progress} />}
      <View style={styles.chips} pointerEvents="box-none">
        {!!item.location && <View style={styles.chip}><Feather name="map-pin" size={12} color={C.fg} /><T numberOfLines={1} style={styles.chipText}>{item.location}</T></View>}
        <Pressable onPress={() => openSound(item)} hitSlop={6} style={[styles.chip, { flexShrink: 1 }]} accessibilityLabel="Open sound"><Feather name="music" size={12} color={C.fg} /><T numberOfLines={1} style={styles.chipText}>{sound}</T></Pressable>
      </View>
      {active && <Pressable onPress={onToggleMute} hitSlop={10} style={styles.mute} accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}>
        <Feather name={muted ? 'volume-x' : 'volume-2'} size={15} color={C.fg} />
      </Pressable>}
      <View style={styles.expand} pointerEvents="none"><Feather name="maximize-2" size={13} color={C.fg} /></View>
    </Pressable>
    <View style={styles.body}>
      <PostInfo item={item} userId={userId} a={a} lines={1} />
      <View style={styles.divider} />
      <ActionRow item={item} userId={userId} a={a} onComments={() => setCommentsOpen(true)} onHide={onHide} />
    </View>
    <CommentsSheet item={item} userId={userId} visible={commentsOpen} onClose={() => setCommentsOpen(false)} />
    <VideoOptions item={item} userId={userId} a={a} visible={optionsOpen} onClose={() => setOptionsOpen(false)} onHide={onHide} player={active ? player : null} />
  </View>;
}

export default function FeedScreen() {
  // Measure the space between the top tabs and the bottom bar, so one whole card fits any phone.
  const [listHeight, setListHeight] = useState(0);
  const cardHeight = Math.max(360, listHeight - GAP * 2);
  const step = cardHeight + GAP;
  const focused = useIsFocused();
  const { userId: sessionUser } = useSession();
  const [tab, setTab] = useState<Tab>('foryou');
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [userId, setUserId] = useState<string>();
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [muted, setMuted] = useState(true);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    setError('');
    if (tab === 'fire') { setLoading(false); return; }
    const { data } = await getSessionSafe();
    const uid = data.session?.user.id;
    setUserId(uid);
    if (tab === 'saved') { setVideos(await savedVideos()); setLoading(false); return; }
    const cacheKey = `feed:${tab}:${uid ?? 'guest'}`;
    const saved = await readCache<FeedVideo[]>(cacheKey);
    if (saved?.length) { setVideos(saved); setLoading(false); } else setLoading(true);
    try {
      const fresh = await fetchFeed(tab, uid);
      setOffline(false);
      writeCache(cacheKey, fresh.slice(0, 20));
      setVideos(fresh);
    } catch (e) {
      if (isOffline(e)) {
        const kept = await offlineVideos();
        setOffline(true);
        if (kept.length) setVideos(kept);
        else if (!saved?.length) setError('You’re offline. Videos you watch will be saved here for next time.');
      } else if (!saved?.length) setError('Check your internet, then pull down to try again.');
    } finally { setLoading(false); }
  }, [tab, sessionUser]);
  useEffect(() => { void load(); }, [load]);
  // Bottom of the feed, like TikTok: pull past the last video, the comet spins while Streamy
  // looks for more, then the feed moves on to the new videos or slides back if there are none.
  const [more, setMore] = useState<'idle' | 'loading'>('idle');
  const moreBusy = useRef(false);
  const videosRef = useRef<FeedVideo[]>([]);
  videosRef.current = videos;
  useEffect(() => { setMore('idle'); }, [tab]);
  const loadMore = useCallback(async (): Promise<number> => {
    if (moreBusy.current || tab === 'saved' || tab === 'fire' || offline) return 0;
    moreBusy.current = true; setMore('loading');
    try {
      const fresh = await fetchFeed(tab, userId);
      const have = new Set(videosRef.current.map((v) => v.id));
      const extra = fresh.filter((v) => !have.has(v.id));
      if (extra.length) setVideos((list) => [...list, ...extra.filter((v) => !list.some((x) => x.id === v.id))]);
      return extra.length;
    } catch { return 0; } finally { moreBusy.current = false; setMore('idle'); }
  }, [tab, userId, offline]);
  const listRef = useRef<FlatList<FeedVideo>>(null);
  const pulling = useRef(false);
  const pullMore = async (count: number) => {
    if (pulling.current) return;
    pulling.current = true;
    const last = Math.max(0, (count - 1) * step);
    listRef.current?.scrollToOffset({ offset: last + FOOTER, animated: true });
    const started = Date.now();
    const added = offline ? 0 : await loadMore();
    await new Promise((r) => setTimeout(r, Math.max(0, 900 - (Date.now() - started))));
    if (added > 0) setTimeout(() => listRef.current?.scrollToOffset({ offset: count * step, animated: true }), 60);
    else {
      listRef.current?.scrollToOffset({ offset: last, animated: true });
      toast(offline ? 'You’re offline' : 'No new videos yet. Check back soon');
    }
    pulling.current = false;
  };
  const hide = (id: string) => setVideos((list) => list.filter((v) => v.id !== id));
  useEffect(() => (tab === 'saved' ? onSavedChange(() => { void savedVideos().then(setVideos); }) : undefined), [tab]);

  const searching = searchOpen && search.trim().length > 0;
  const shown = videos;
  useEffect(() => {
    const v = shown[active];
    if (!supabase || !v || !focused) return;
    const t = setTimeout(() => {
      void rememberWatched(v);
    }, 2000);
    return () => clearTimeout(t);
  }, [active, shown[active]?.id, offline, focused]);

  // The card most on screen plays; the others show their picture.
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable && v.index != null);
    if (first?.index != null) setActive(first.index);
  }).current;
  const viewConfig = useRef({ itemVisiblePercentThreshold: 60, minimumViewTime: 150 }).current;

  const open = (index: number) => {
    setFeedSession(shown);
    router.push({ pathname: '/video/[id]', params: { id: shown[index].bunny_video_id, from: 'feed', index: String(index) } });
  };
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return <SafeAreaView style={styles.screen} edges={['top']}>
    <View style={styles.header}>
      <View style={styles.topbar}>
        <BrandLogo size="small" />
        <View style={styles.topActions}>
          <Pressable accessibilityLabel="Search" hitSlop={8} onPress={() => { setSearchOpen((o) => !o); setSearch(''); }}><Feather name="search" size={21} color={C.fg} /></Pressable>
          <Pressable accessibilityLabel="Activity" hitSlop={8} onPress={() => router.push(userId ? '/activity' : '/auth')}><Feather name="bell" size={21} color={C.fg} /></Pressable>
        </View>
      </View>
      {searchOpen && <TextInput allowFontScaling={false} value={search} onChangeText={setSearch} placeholder="Search names, @usernames or #hashtags" placeholderTextColor={C.muted} style={styles.searchInput} autoCapitalize="none" autoFocus />}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        <View style={styles.pillGroup}>
          {tabs.map((t) => <Pressable key={t.id} onPress={() => { setTab(t.id); setActive(0); }} style={[styles.pill, t.id === tab && styles.pillOn]}>
            {t.id === 'fire' && <FlameIcon size={13} color={C.primary} />}
            <T style={[styles.pillText, t.id === tab && styles.pillTextOn]}>{t.title}</T>
            {t.id === tab && <View style={styles.pillLine} />}
          </Pressable>)}
        </View>
      </ScrollView>
    </View>

    {searching ? <View style={{ flex: 1 }}><SearchResults query={search} /></View>
      : tab === 'fire' ? <View style={{ flex: 1 }}><FireHub userId={userId} /></View>
      : loading ? <View style={styles.listArea} onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}>{listHeight > 0 && <View style={{ padding: GAP, gap: GAP }}><SkeletonCard height={cardHeight} /></View>}</View>
      : error ? <View style={styles.center}><T style={styles.emptyTitle}>{offline ? 'No internet' : 'Couldn’t load videos'}</T><T style={styles.helper}>{error}</T><Pressable onPress={() => void load()}><T style={styles.retry}>Try again</T></Pressable></View>
      : shown.length === 0 ? <View style={styles.center}>
          <T style={styles.emptyTitle}>{tab === 'saved' ? 'Nothing kept yet' : tab === 'following' && !userId ? 'Sign in to see who you follow' : 'No videos yet'}</T>
          <T style={styles.helper}>{tab === 'saved' ? 'Tap Keep on a video to save it here, even offline.' : 'Be the first to post on the Fun Side.'}</T>
          {tab !== 'saved' && <Pressable style={styles.primaryButton} onPress={() => router.push(userId ? '/upload' : '/auth')}><T style={styles.buttonText}>{userId ? 'Post a video' : 'Sign in'}</T></Pressable>}
        </View>
      : <View style={styles.listArea} onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}>{listHeight > 0 && <FlatList ref={listRef} data={shown} keyExtractor={(item) => item.id} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}
          ItemSeparatorComponent={Gap}
          snapToOffsets={shown.map((_, i) => i * step)} snapToEnd={false} decelerationRate="fast" disableIntervalMomentum
          onScrollEndDrag={(e) => { if (!search.trim() && tab !== 'saved' && e.nativeEvent.contentOffset.y > (shown.length - 1) * step + 36) void pullMore(shown.length); }}
          getItemLayout={(_, i) => ({ length: step, offset: GAP + step * i, index: i })}
          windowSize={5} initialNumToRender={2} maxToRenderPerBatch={3} removeClippedSubviews
          onViewableItemsChanged={onViewable} viewabilityConfig={viewConfig}
          onEndReachedThreshold={0.6} onEndReached={() => { if (!search.trim()) void loadMore(); }}
          ListFooterComponent={tab === 'saved' || search.trim() ? null : <FeedEnd loading={more === 'loading'} offline={offline} />}
          renderItem={({ item, index }) => <PostCard item={item} active={focused && index === active} cardHeight={cardHeight} userId={userId} muted={muted} onToggleMute={() => setMuted((m) => !m)} onOpen={() => open(index)} onHide={() => hide(item.id)} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={C.primary} colors={[C.primary]} />} />}</View>}

    {offline && tab !== 'fire' && tab !== 'saved' && videos.length > 0 && <View pointerEvents="none" style={styles.offlinePill}><T style={styles.offlineText}>Offline · your last {videos.length} videos</T></View>}
  </SafeAreaView>;
}

function Gap() { return <View style={{ height: GAP }} />; }

/** Under the last video: shows while you pull up, the comet spins while Streamy looks for more. */
function FeedEnd({ loading, offline }: { loading: boolean; offline: boolean }) {
  return <View style={styles.feedEnd}>
    <CometLoader size={38} />
    <T style={styles.feedEndTitle}>{offline ? 'You’re offline' : loading ? 'Finding more vibes…' : 'Pull up for more'}</T>
  </View>;
}

const styles = StyleSheet.create({
  feedEnd: { height: FOOTER, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  feedEndTitle: { color: C.fg, fontSize: 14, fontWeight: '700', fontFamily: 'body' },
  screen: { flex: 1, backgroundColor: C.bg },
  header: { borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 8 },
  topbar: { height: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  searchInput: { marginHorizontal: 12, marginBottom: 6, height: 38, borderRadius: 19, backgroundColor: C.secondary, color: C.fg, paddingHorizontal: 14, fontSize: 14 },
  pills: { paddingHorizontal: 12 },
  pillGroup: { flexDirection: 'row', backgroundColor: C.secondary, borderRadius: 12, padding: 3, gap: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: 13, borderRadius: 9 },
  pillOn: { backgroundColor: '#26272B' },
  pillText: { color: C.muted, fontSize: 13, fontWeight: '600' },
  pillTextOn: { color: C.fg, fontWeight: '700' },
  pillLine: { position: 'absolute', bottom: 3, left: 13, right: 13, height: 2, borderRadius: 1, backgroundColor: C.primary },
  listArea: { flex: 1 },
  list: { padding: GAP },
  brokenBox: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#111' },
  brokenText: { color: C.fg, fontSize: 15, fontWeight: '700' },
  helperSmall: { color: C.muted, fontSize: 12 },
  card: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  media: { flex: 1, backgroundColor: '#111', overflow: 'hidden' },
  loader: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  chips: { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '62%', height: 28, paddingHorizontal: 10, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.55)' },
  chipText: { color: C.fg, fontSize: 12, fontWeight: '500', flexShrink: 1 },
  mute: { position: 'absolute', right: 10, bottom: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  expand: { position: 'absolute', left: 10, bottom: 10, width: 28, height: 28, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  body: { padding: 14, gap: 12 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyTitle: { fontFamily: 'display', color: C.fg, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  helper: { color: C.muted, marginTop: 8, textAlign: 'center', fontSize: 14 },
  retry: { color: C.primary, fontWeight: '700', marginTop: 18, fontSize: 14 },
  primaryButton: { backgroundColor: C.primary, marginTop: 18, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  offlinePill: { position: 'absolute', top: 104, alignSelf: 'center', backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  offlineText: { color: C.fg, fontSize: 12, fontWeight: '600' },
});
