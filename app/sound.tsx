import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../components/AppText';
import { fetchSound, type FeedVideo } from '../lib/feed';
import { setFeedSession } from '../lib/feedSession';
import { formatCount } from '../lib/videoActions';
import { isOffline, readCache, writeCache } from '../lib/offline';

const CDN = 'https://vz-e91c29a7-705.b-cdn.net';

/** A sound and every video that uses it. Tap a video to watch them full screen. */
export default function SoundScreen() {
  const { name, creator } = useLocalSearchParams<{ name: string; creator?: string }>();
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const key = `sound:${creator ?? ''}:${name}`;

  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = await readCache<FeedVideo[]>(key);
      if (saved?.length && alive) { setVideos(saved); setLoading(false); }
      try {
        const fresh = await fetchSound(name ?? '', creator);
        if (!alive) return;
        setVideos(fresh); writeCache(key, fresh.slice(0, 30)); setNote('');
      } catch (e) {
        if (alive) setNote(isOffline(e) ? 'You’re offline. Showing what was saved.' : 'Couldn’t load this sound.');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [key]);

  const open = (i: number) => {
    setFeedSession(videos);
    router.push({ pathname: '/video/[id]', params: { id: videos[i].bunny_video_id, from: 'feed', index: String(i) } });
  };
  const eyes = videos.reduce((s, v) => s + (v.views_count ?? 0), 0);

  return <SafeAreaView style={styles.screen} edges={['top']}>
    <View style={styles.bar}>
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back"><Feather name="chevron-left" size={26} color="#F8F8F8" /></Pressable>
      <Text allowFontScaling={false} style={styles.barTitle}>Sound</Text>
      <View style={{ width: 26 }} />
    </View>
    <View style={styles.head}>
      <LinearGradient colors={['#A37AFF', '#FB2C5F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.disc}>
        <Feather name="music" size={30} color="#fff" />
      </LinearGradient>
      <View style={{ flex: 1, gap: 4 }}>
        <Text allowFontScaling={false} numberOfLines={2} style={styles.name}>{name}</Text>
        <Text allowFontScaling={false} style={styles.meta}>{videos.length} {videos.length === 1 ? 'video' : 'videos'} · {formatCount(eyes)} views</Text>
        <Pressable onPress={() => router.push('/upload')} style={styles.use} accessibilityLabel="Make a video">
          <Feather name="plus" size={15} color="#fff" /><Text allowFontScaling={false} style={styles.useText}>Make a video</Text>
        </Pressable>
      </View>
    </View>
    {!!note && <Text allowFontScaling={false} style={styles.note}>{note}</Text>}
    {loading ? <ActivityIndicator color="#FB2C5F" style={{ marginTop: 40 }} />
      : <FlatList data={videos} numColumns={3} keyExtractor={(v) => v.id} contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={<Text allowFontScaling={false} style={styles.empty}>No videos use this sound yet</Text>}
          renderItem={({ item, index }) => <Pressable style={styles.tile} onPress={() => open(index)} accessibilityLabel="Watch video">
            <Image source={{ uri: `${CDN}/${item.bunny_video_id}/thumbnail.jpg?width=360` }} style={StyleSheet.absoluteFill} />
            <View style={styles.tileEyes}><Feather name="eye" size={11} color="#fff" /><Text allowFontScaling={false} style={styles.tileText}>{formatCount(item.views_count)}</Text></View>
          </Pressable>} />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  bar: { height: 48, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barTitle: { color: '#F8F8F8', fontSize: 16, fontWeight: '700', fontFamily: 'display' },
  head: { flexDirection: 'row', gap: 14, padding: 16, alignItems: 'center' },
  disc: { width: 84, height: 84, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  name: { color: '#F8F8F8', fontSize: 17, fontWeight: '700' },
  meta: { color: '#97989F', fontSize: 13 },
  use: { marginTop: 6, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FB2C5F', borderRadius: 10, paddingHorizontal: 14, height: 34 },
  useText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  note: { color: '#97989F', fontSize: 12, textAlign: 'center', paddingBottom: 6 },
  empty: { color: '#97989F', textAlign: 'center', marginTop: 40, fontSize: 14 },
  tile: { width: '33.333%', aspectRatio: 3 / 4, borderWidth: 1, borderColor: '#000', backgroundColor: '#111' },
  tileEyes: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  tileText: { color: '#fff', fontSize: 12, fontWeight: '700', textShadowColor: 'rgba(0,0,0,.8)', textShadowRadius: 3 },
});
