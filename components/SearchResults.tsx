import { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text } from './AppText';
import { Avatar, P } from './VideoPost';
import { CometLoader } from './CometLoader';
import { searchStreamy, type Person } from '../lib/search';
import { setFeedSession } from '../lib/feedSession';
import { coverUrl } from '../lib/videoSource';
import { formatCount } from '../lib/videoActions';
import type { FeedVideo } from '../lib/feed';

/** Search results under the search bar: people first, then videos. */
export function SearchResults({ query }: { query: string }) {
  const { width } = useWindowDimensions();
  const [people, setPeople] = useState<Person[]>([]);
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [state, setState] = useState<'loading' | 'done' | 'error'>('loading');
  useEffect(() => {
    let alive = true;
    setState('loading');
    const t = setTimeout(() => {
      searchStreamy(query)
        .then((r) => { if (alive) { setPeople(r.people); setVideos(r.videos); setState('done'); } })
        .catch(() => { if (alive) setState('error'); });
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [query]);

  const tile = (width - 12 * 2 - 6 * 2) / 3;
  const openVideo = (i: number) => {
    setFeedSession(videos);
    router.push({ pathname: '/video/[id]', params: { id: videos[i].bunny_video_id, from: 'feed', index: String(i) } });
  };

  if (state === 'loading') return <View style={styles.center}><CometLoader size={42} /></View>;
  if (state === 'error') return <View style={styles.center}><Feather name="wifi-off" size={24} color={P.muted} /><Text allowFontScaling={false} style={styles.emptyTitle}>Can’t search right now</Text><Text allowFontScaling={false} style={styles.help}>Check your internet and try again.</Text></View>;
  if (!people.length && !videos.length) return <View style={styles.center}><Feather name="search" size={24} color={P.muted} /><Text allowFontScaling={false} style={styles.emptyTitle}>No results for “{query.trim()}”</Text><Text allowFontScaling={false} style={styles.help}>Try a profile name, @username or #hashtag.</Text></View>;

  return <FlatList
    data={videos}
    keyExtractor={(v) => v.id}
    numColumns={3}
    keyboardShouldPersistTaps="handled"
    contentContainerStyle={styles.list}
    columnWrapperStyle={{ gap: 6 }}
    ListHeaderComponent={<View>
      {people.length > 0 && <Text allowFontScaling={false} style={styles.section}>People</Text>}
      {people.map((p) => <Pressable key={p.id} onPress={() => router.push({ pathname: '/profile/[id]', params: { id: p.id } })} style={styles.person} accessibilityLabel={`Open ${p.display_name || p.username}`}>
        <Avatar path={p.avatar_url} name={p.display_name || p.username} size={44} />
        <View style={{ flex: 1 }}>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.name}>{p.display_name?.trim() || p.username}</Text>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.username}>@{p.username}{p.followers_count ? ` · ${formatCount(p.followers_count)} followers` : ''}</Text>
        </View>
        <Feather name="chevron-right" size={18} color={P.muted} />
      </Pressable>)}
      {videos.length > 0 && <Text allowFontScaling={false} style={[styles.section, { marginTop: people.length ? 16 : 0 }]}>Videos</Text>}
    </View>}
    renderItem={({ item, index }) => <Pressable onPress={() => openVideo(index)} style={[styles.tile, { width: tile, height: tile * 1.5 }]} accessibilityLabel="Watch video">
      <Image source={{ uri: coverUrl(item.bunny_video_id, 300) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <View style={styles.views}><Feather name="play" size={10} color="#fff" /><Text allowFontScaling={false} style={styles.viewsText}>{formatCount(item.views_count)}</Text></View>
    </Pressable>}
  />;
}

const styles = StyleSheet.create({
  list: { padding: 12, gap: 6, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 28 },
  emptyTitle: { color: P.fg, fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  help: { color: P.muted, fontSize: 13, textAlign: 'center' },
  section: { color: P.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  name: { color: P.fg, fontSize: 15, fontWeight: '700' },
  username: { color: P.muted, fontSize: 13, marginTop: 1 },
  tile: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#111' },
  views: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3 },
  viewsText: { color: '#fff', fontSize: 11, fontWeight: '700', textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 3 },
});
