import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { Text } from '../../components/AppText';
import { supabase } from '../../lib/supabase';
import { videoUrl, type FeedVideo } from '../../lib/feed';
import { coverUrl } from '../../lib/videoSource';
import { getFeedSession } from '../../lib/feedSession';
import { useVideoActions } from '../../lib/videoActions';
import { ActionRow, CommentsSheet, PostInfo } from '../../components/VideoPost';
import { rememberWatched } from '../../lib/offline';
import { recordWatch } from '../../lib/watch';
import { CometLoader } from '../../components/CometLoader';
import { SeekBar } from '../../components/SeekBar';
import { getSessionSafe } from '../../lib/session';
import { usePlayback } from '../../lib/playback';
import { PlayBadge } from '../../components/PlayBadge';
import { VideoOptions } from '../../components/VideoOptions';

const select = '*, profiles(username, display_name, avatar_url)';

/**
 * Full-screen Streamy player. Swipe up/down for the next video.
 * Tap = pause/play. Double tap = hide or show the words and buttons, to watch the plain video.
 */
export default function VideoScreen() {
  const { id, user, from, index } = useLocalSearchParams<{ id: string; user?: string; from?: string; index?: string }>();
  const { height, width } = useWindowDimensions();
  const fromFeed = from === 'feed' && getFeedSession().length > 0;
  const [items, setItems] = useState<FeedVideo[]>(() => (fromFeed ? getFeedSession() : []));
  const [active, setActive] = useState(() => (fromFeed ? Math.min(Number(index) || 0, getFeedSession().length - 1) : 0));
  const [userId, setUserId] = useState<string>();
  const [clean, setClean] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => { void getSessionSafe().then(({ data }) => setUserId(data.session?.user.id)); }, []);
  useEffect(() => {
    if (fromFeed || !supabase || !id) return;
    let alive = true;
    void (async () => {
      const q = user
        ? supabase.from('videos').select(select).eq('user_id', user).order('created_at', { ascending: false }).limit(60)
        : supabase.from('videos').select(select).eq('bunny_video_id', id).limit(1);
      const { data } = await q;
      if (!alive || !data?.length) return;
      const list = data as unknown as FeedVideo[];
      setActive(Math.max(0, list.findIndex((v) => v.bunny_video_id === id)));
      setItems(list);
    })();
    return () => { alive = false; };
  }, [id, user, fromFeed]);
  useEffect(() => { if (items[active]) void rememberWatched(items[active]); }, [active, items]);

  return <View style={styles.page}>
    {items.length === 0
      ? <View style={{ height, width }}><Image source={{ uri: coverUrl(id) }} style={StyleSheet.absoluteFill} resizeMode="cover" /><View style={styles.center}><CometLoader /></View></View>
      : <FlatList
          key={items.length}
          data={items}
          keyExtractor={(v) => v.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          initialScrollIndex={Math.min(active, items.length - 1)}
          getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          windowSize={3} initialNumToRender={1} maxToRenderPerBatch={2}
          onMomentumScrollEnd={(e) => setActive(Math.round(e.nativeEvent.contentOffset.y / height))}
          renderItem={({ item, index: i }) => <Clip item={item} onHide={() => setItems((list) => list.filter((v) => v.id !== item.id))} active={i === active} near={Math.abs(i - active) <= 1} height={height} width={width} userId={userId} clean={clean} onToggleClean={() => setClean((c) => !c)} muted={muted} />}
        />}
    {!clean && <SafeAreaView edges={['top']} style={styles.bar} pointerEvents="box-none">
      <Pressable onPress={() => router.back()} hitSlop={12} style={styles.round} accessibilityLabel="Back"><Feather name="chevron-left" size={24} color="#F8F8F8" /></Pressable>
      <View style={styles.tabs}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={6} style={[styles.tab, styles.tabOn]} accessibilityLabel="Fun">
          <Text allowFontScaling={false} style={[styles.tabText, styles.tabTextOn]}>Fun</Text><View style={styles.tabLine} />
        </Pressable>
        <Pressable onPress={() => router.navigate('/chat')} hitSlop={6} style={styles.tab} accessibilityLabel="Chat">
          <Text allowFontScaling={false} style={styles.tabText}>Chat</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => setMuted((m) => !m)} hitSlop={12} style={styles.round} accessibilityLabel={muted ? 'Turn sound on' : 'Turn sound off'}><Feather name={muted ? 'volume-x' : 'volume-2'} size={18} color="#F8F8F8" /></Pressable>
    </SafeAreaView>}
  </View>;
}

function Clip({ item, active, near, height, width, userId, clean, onToggleClean, muted, onHide }: { item: FeedVideo; onHide: () => void; active: boolean; near: boolean; height: number; width: number; userId?: string; clean: boolean; onToggleClean: () => void; muted: boolean }) {
  const insets = useSafeAreaInsets();
  const a = useVideoActions(item, userId);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [broken, setBroken] = useState(false);
  const lastTap = useRef(0);
  const single = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (single.current) clearTimeout(single.current); }, []);
  useEffect(() => { if (!active) setPaused(false); }, [active]);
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

  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      // Double tap: hide or show everything on top of the video.
      if (single.current) clearTimeout(single.current);
      single.current = null; lastTap.current = 0;
      onToggleClean();
      return;
    }
    lastTap.current = now;
    single.current = setTimeout(() => { single.current = null; setPaused((p) => !p); }, 280);
  };

  return <View style={{ height, width, backgroundColor: '#000' }}>
    {!ready && <Image source={{ uri: coverUrl(item.bunny_video_id) }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
    {near && !broken && <ClipPlayer onError={() => setBroken(true)} id={item.bunny_video_id} playing={active && !paused} muted={muted} playerRef={playerRef} onPlayer={setPlayer} onReady={() => { setReady(true); try { duration.current = playerRef.current?.duration || undefined; } catch { /* player closed */ } }} />}
    {active && !broken && (!ready || (buffering && !paused)) && <View pointerEvents="none" style={styles.center}><CometLoader /></View>}
    <Pressable style={StyleSheet.absoluteFill} onPress={onTap} onLongPress={() => setOptionsOpen(true)} delayLongPress={350} accessibilityLabel="Tap to pause, double tap to hide buttons, long press for options" />
    {active && !broken && <PlayBadge paused={paused} />}
    {broken && <View pointerEvents="none" style={styles.center}><Feather name="film" size={30} color="#97989F" /><Text allowFontScaling={false} style={styles.brokenText}>This video isn’t available</Text><Text allowFontScaling={false} style={styles.brokenHelp}>Swipe up for the next one</Text></View>}
    {!clean && <LinearGradient pointerEvents="box-none" colors={['transparent', 'rgba(0,0,0,0.85)']} style={[styles.bottom, { paddingBottom: 16 + insets.bottom }]}>
      <PostInfo item={item} userId={userId} a={a} onDark />
      <View style={styles.divider} />
      <ActionRow item={item} userId={userId} a={a} onComments={() => setCommentsOpen(true)} onHide={onHide} />
    </LinearGradient>}
    {active && <SeekBar player={player} progress={progress} style={{ bottom: insets.bottom }} />}
    <CommentsSheet item={item} userId={userId} visible={commentsOpen} onClose={() => setCommentsOpen(false)} />
    <VideoOptions item={item} userId={userId} a={a} visible={optionsOpen} onClose={() => setOptionsOpen(false)} onHide={onHide} player={player} onClean={clean ? undefined : onToggleClean} />
  </View>;
}

function ClipPlayer({ id, playing, muted, onReady, onError, playerRef, onPlayer }: { onError: () => void; id: string; playing: boolean; muted: boolean; onReady: () => void; playerRef: { current: VideoPlayer | null }; onPlayer: (p: VideoPlayer | null) => void }) {
  const player = useVideoPlayer({ uri: videoUrl(id), useCaching: true }, (p) => { p.loop = true; });
  useEffect(() => { playerRef.current = player; onPlayer(player); return () => { playerRef.current = null; onPlayer(null); }; }, [player]);
  useEffect(() => { if (playing) player.play(); else player.pause(); }, [playing, player]);
  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => { if (status === 'error') onError(); });
    return () => sub.remove();
  }, [player]);
  return <VideoView pointerEvents="none" player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} onFirstFrameRender={onReady} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 12, paddingTop: 6, flexDirection: 'row', justifyContent: 'space-between' },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 38, paddingHorizontal: 4, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.45)' },
  tab: { height: 30, paddingHorizontal: 16, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: 'rgba(255,255,255,0.12)' },
  tabText: { color: 'rgba(248,248,248,0.65)', fontSize: 14, fontWeight: '700' },
  tabTextOn: { color: '#F8F8F8' },
  tabLine: { position: 'absolute', bottom: 3, width: 14, height: 2, borderRadius: 1, backgroundColor: '#FB2C5F' },
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 60, gap: 12 },
  brokenText: { color: '#F8F8F8', fontSize: 16, fontWeight: '700', marginTop: 10 },
  brokenHelp: { color: '#97989F', fontSize: 13, marginTop: 4 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.18)' },
});
