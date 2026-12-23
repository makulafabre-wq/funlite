import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../components/AppText';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { fetchActivity, markActivitySeen, type ActivityItem } from '../lib/notifications';
import { isOffline, readCache, writeCache } from '../lib/offline';

const PINK = '#FB2C5F';
const ICONS: Record<ActivityItem['type'], keyof typeof Feather.glyphMap> = { follow: 'user-plus', like: 'heart', comment: 'message-square' };

function ago(at: string) {
  const s = Math.max(0, (Date.now() - new Date(at).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** New followers, likes and comments. Tap a person to see their profile. */
export default function ActivityScreen() {
  const { userId, ready } = useSession();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    const key = `activity:${userId}`;
    const saved = await readCache<ActivityItem[]>(key);
    if (saved) { setItems(saved); setLoading(false); }
    try {
      const since = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
      const fresh = await fetchActivity(userId, since, 50);
      setItems(fresh); setNote(''); writeCache(key, fresh.slice(0, 60));
      markActivitySeen(userId);
    } catch (e) {
      setNote(isOffline(e) ? 'You’re offline. Showing saved activity.' : 'Couldn’t refresh activity.');
    } finally { setLoading(false); }
  }, [userId]);

  useEffect(() => { if (ready && !userId) router.replace('/auth'); else void load(); }, [ready, userId, load]);

  return <SafeAreaView style={styles.page} edges={['top']}>
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} hitSlop={10}><Feather name="chevron-left" size={26} color="#F8F8F8" /></Pressable>
      <Text allowFontScaling={false} style={styles.title}>Activity</Text>
      <View style={{ width: 26 }} />
    </View>
    {!!note && <Text allowFontScaling={false} style={styles.note}>{note}</Text>}
    {loading ? <ActivityIndicator color={PINK} style={{ flex: 1 }} /> :
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={PINK} colors={[PINK]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<View style={styles.empty}><Feather name="bell" size={34} color="#97989F" /><Text allowFontScaling={false} style={styles.emptyTitle}>No activity yet</Text><Text allowFontScaling={false} style={styles.emptyText}>New crew members, Big ups and talks on your videos show up here.</Text></View>}
        renderItem={({ item }) => <Pressable style={styles.row} android_ripple={{ color: 'rgba(255,255,255,0.06)' }} onPress={() => router.push({ pathname: '/profile/[id]', params: { id: item.actorId } })}>
          <View style={styles.avatar}><Text allowFontScaling={false} style={styles.avatarText}>{item.actorName.slice(0, 1).toUpperCase()}</Text><View style={styles.badge}><Feather name={ICONS[item.type]} size={11} color="#fff" /></View></View>
          <Text allowFontScaling={false} style={styles.text} numberOfLines={2}><Text style={styles.name}>{item.actorName}</Text> {item.text}</Text>
          <Text allowFontScaling={false} style={styles.time}>{ago(item.at)}</Text>
        </Pressable>}
      />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, height: 52, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#26272B' },
  title: { color: '#F8F8F8', fontSize: 17, fontWeight: '800' },
  note: { color: '#97989F', fontSize: 12, textAlign: 'center', paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#1A1B1E', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#F8F8F8', fontSize: 18, fontWeight: '800' },
  badge: { position: 'absolute', right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#000' },
  text: { flex: 1, color: '#D7D8DC', fontSize: 14, lineHeight: 19 },
  name: { color: '#F8F8F8', fontWeight: '800' },
  time: { color: '#97989F', fontSize: 12 },
  empty: { alignItems: 'center', padding: 40, gap: 8, marginTop: 60 },
  emptyTitle: { color: '#F8F8F8', fontSize: 17, fontWeight: '800' },
  emptyText: { color: '#97989F', fontSize: 14, textAlign: 'center' },
});
