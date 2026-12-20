import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Text } from '../../components/AppText';
import { supabase } from '../../lib/supabase';
import { videoUrl } from '../../lib/feed';

const CDN = 'https://vz-e91c29a7-705.b-cdn.net';
type Item = { bunny_video_id: string; caption?: string | null };

/** Plays a Funtok video inside the app. With `user`, swipe up/down through that person's videos. */
export default function VideoScreen() {
  const { id, user } = useLocalSearchParams<{ id: string; user?: string }>();
  const { height, width } = useWindowDimensions();
  const [items, setItems] = useState<Item[]>([{ bunny_video_id: id }]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!supabase || !id) return;
    let alive = true;
    void (async () => {
      const q = user
        ? supabase.from('videos').select('bunny_video_id,caption').eq('user_id', user).order('created_at', { ascending: false }).limit(60)
        : supabase.from('videos').select('bunny_video_id,caption').eq('bunny_video_id', id).limit(1);
      const { data } = await q;
      if (!alive || !data?.length) return;
      const list = data as Item[];
      const start = Math.max(0, list.findIndex((v) => v.bunny_video_id === id));
      setItems(list); setActive(start);
    })();
    return () => { alive = false; };
  }, [id, user]);

  return <View style={styles.page}>
    <FlatList
      key={items.length}
      data={items}
      keyExtractor={(v, i) => `${v.bunny_video_id}:${i}`}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      initialScrollIndex={Math.min(active, items.length - 1)}
      getItemLayout={(_, index) => ({ length: height, offset: height * index, index })}
      onMomentumScrollEnd={(e) => setActive(Math.round(e.nativeEvent.contentOffset.y / height))}
      renderItem={({ item, index }) => <Clip item={item} active={index === active} height={height} width={width} />}
    />
    <SafeAreaView edges={['top']} style={styles.bar}>
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back"><Feather name="chevron-left" size={30} color="#F8F8F8" /></Pressable>
    </SafeAreaView>
  </View>;
}

function Clip({ item, active, height, width }: { item: Item; active: boolean; height: number; width: number }) {
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const player = useVideoPlayer({ uri: videoUrl(item.bunny_video_id), useCaching: true }, (p) => { p.loop = true; });
  useEffect(() => { if (active && !paused) player.play(); else player.pause(); }, [active, paused, player]);
  return <Pressable style={{ height, width }} onPress={() => setPaused((v) => !v)}>
    {!ready && <Image source={{ uri: `${CDN}/${item.bunny_video_id}/thumbnail.jpg` }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
    <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} onFirstFrameRender={() => setReady(true)} />
    {!ready && active && <ActivityIndicator color="#FB2C5F" style={StyleSheet.absoluteFill} />}
    {paused && <View style={styles.center}><Feather name="play" size={56} color="rgba(255,255,255,0.85)" /></View>}
    {!!item.caption && <Text allowFontScaling={false} numberOfLines={3} style={styles.caption}>{item.caption}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  bar: { position: 'absolute', top: 0, left: 0, paddingHorizontal: 10, paddingTop: 6 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  caption: { position: 'absolute', left: 14, right: 70, bottom: 40, color: '#F8F8F8', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
});
