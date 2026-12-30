import { MaterialCommunityIcons } from '@expo/vector-icons';
import { FlameIcon, ShuffleIcon, UsersIcon } from './ColorIcons';
import { useEffect, useState } from 'react';
import { Alert, ActivityIndicator, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { avatarUrl } from '../lib/avatar';

const PINK = '#FB2C5F';

export function FireHub({ userId }: { userId?: string }) {
  const [joining, setJoining] = useState<'battle' | 'random' | 'watch' | null>(null);
  const [rooms, setRooms] = useState<Array<{ id: string; host_id: string; guest_id: string | null; host_votes: number; guest_votes: number }>>([]);
  const [profiles, setProfiles] = useState<Record<string, { username: string; avatar_url: string | null }>>({});
  const [avatars, setAvatars] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    const client = supabase;
    let alive = true;
    const load = async () => {
      setLoading(true);
      const { data } = await client.from('live_rooms').select('id,host_id,guest_id,host_votes,guest_votes').eq('status', 'live').eq('mode', 'battle').gt('started_at', new Date(Date.now() - 180_000).toISOString()).order('started_at', { ascending: false }).limit(20);
      const nextRooms = (data ?? []) as typeof rooms;
      if (!alive) return;
      setRooms(nextRooms);
      const ids = Array.from(new Set(nextRooms.flatMap((room) => [room.host_id, room.guest_id].filter(Boolean) as string[])));
      if (ids.length) {
        const { data: people } = await client.from('profiles').select('id,username,avatar_url').in('id', ids);
        const peopleMap = Object.fromEntries((people ?? []).map((person) => [person.id, { username: person.username, avatar_url: person.avatar_url }]));
        setProfiles(peopleMap);
        const resolved = await Promise.all(ids.map(async (id) => [id, await avatarUrl(client, peopleMap[id]?.avatar_url)] as const));
        setAvatars(Object.fromEntries(resolved.filter((entry) => entry[1]).map((entry) => [entry[0], entry[1]!])));
      }
      setLoading(false);
    };
    void load();
    const timer = setInterval(() => void load(), 8000);
    const channel = client.channel('native-fire-rooms').on('postgres_changes', { event: '*', schema: 'public', table: 'live_rooms' }, () => void load()).subscribe();
    return () => { alive = false; clearInterval(timer); void client.removeChannel(channel); };
  }, []);

  const join = async (mode: 'battle' | 'random') => {
    if (!supabase) return;
    if (!userId) { router.push('/auth'); return; }
    if (joining) return;
    setJoining(mode);
    try {
      const { data, error } = await supabase.rpc('join_live', { _mode: mode });
      if (error || !data) throw error ?? new Error('no room');
      router.push({ pathname: '/fire/[id]', params: { id: String(data), viewer: '0' } });
    } catch {
      Alert.alert('Couldn’t start live', 'Check your internet and try again.');
    } finally { setJoining(null); }
  };

  const watch = async (roomId: string) => {
    if (!supabase) return;
    if (!userId) { router.push('/auth'); return; }
    if (joining) return;
    setJoining('watch');
    try {
      const { error } = await supabase.rpc('watch_fire', { _room: roomId });
      if (error) throw error;
      router.push({ pathname: '/fire/[id]', params: { id: roomId, viewer: '1' } });
    } catch {
      Alert.alert('Battle unavailable', 'This battle has ended or is full. Try another one.');
    } finally { setJoining(null); }
  };

  return (
    <View style={styles.content}>
      <View style={styles.heading}>
        <FlameIcon size={25} color={PINK} />
        <Text allowFontScaling={false} style={styles.title}>Fire Live</Text>
      </View>
      <View style={styles.cards}>
        <Pressable disabled={!!joining} onPress={() => void join('battle')} style={[styles.card, styles.battle, !!joining && styles.dim]}>
          <MaterialCommunityIcons name="sword-cross" size={25} color="#fff" />
          <Text allowFontScaling={false} style={styles.cardTitle}>1v1 Battle</Text>
          {joining === 'battle' ? <ActivityIndicator color="#fff" style={{ alignSelf: 'flex-start' }} /> : <Text allowFontScaling={false} style={styles.cardSubtitle}>3-minute battle</Text>}
        </Pressable>
        <Pressable disabled={!!joining} onPress={() => void join('random')} style={[styles.card, !!joining && styles.dim]}>
          <ShuffleIcon size={25} color={PINK} />
          <Text allowFontScaling={false} style={styles.cardTitle}>Random Live</Text>
          {joining === 'random' ? <ActivityIndicator color={PINK} style={{ alignSelf: 'flex-start' }} /> : <Text allowFontScaling={false} style={styles.cardSubtitle}>Meet someone new</Text>}
        </Pressable>
      </View>
      <View style={styles.groupCard}>
        <View style={styles.groupIcon}><UsersIcon size={25} color="#c7a2ff" /></View>
        <View style={styles.groupCopy}>
          <Text allowFontScaling={false} style={styles.cardTitle}>Group Live</Text>
          <Text allowFontScaling={false} style={styles.cardSubtitle}>Coming soon in the app</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color="#97989F" />
      </View>
      <Text allowFontScaling={false} style={styles.sectionTitle}>LIVE BATTLES NOW</Text>
      {loading ? <ActivityIndicator color={PINK} /> : rooms.length === 0 ? <View style={styles.emptyLive}>
        <MaterialCommunityIcons name="broadcast" size={24} color="#97989F" />
        <Text allowFontScaling={false} style={styles.emptyText}>No battles live right now.</Text>
      </View> : <FlatList style={{ flex: 1 }} data={rooms} keyExtractor={(room) => room.id} contentContainerStyle={styles.roomList} showsVerticalScrollIndicator={false} overScrollMode="never" bounces={false} renderItem={({ item: room }) => {
        const host = profiles[room.host_id];
        const guest = room.guest_id ? profiles[room.guest_id] : null;
        return <View key={room.id} style={styles.roomRow}>
          <View style={styles.roomAvatars}>
            {avatars[room.host_id] ? <Image source={{ uri: avatars[room.host_id] }} style={styles.roomAvatar} /> : <View style={[styles.roomAvatar, styles.avatarFallback]}><Text allowFontScaling={false} style={styles.avatarLetter}>{(host?.username || 'C').slice(0, 1).toUpperCase()}</Text></View>}
            {guest && (avatars[room.guest_id!] ? <Image source={{ uri: avatars[room.guest_id!] }} style={[styles.roomAvatar, styles.guestAvatar]} /> : <View style={[styles.roomAvatar, styles.guestAvatar, styles.avatarFallback]}><Text allowFontScaling={false} style={styles.avatarLetter}>{(guest.username || 'C').slice(0, 1).toUpperCase()}</Text></View>)}
          </View>
          <View style={styles.roomCopy}><Text allowFontScaling={false} style={styles.roomName}>@{host?.username || 'Creator'}{guest ? ` vs @${guest.username}` : ''}</Text><Text allowFontScaling={false} style={styles.roomVotes}>{room.host_votes} - {room.guest_votes}</Text></View>
          <Pressable disabled={!!joining} onPress={() => void watch(room.id)} style={styles.watchButton}><Text allowFontScaling={false} style={styles.watchText}>Watch</Text></Pressable>
        </View>;
      }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 18 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 },
  title: { fontFamily: 'display', color: '#fff', fontSize: 24, fontWeight: '800' },
  cards: { flexDirection: 'row', gap: 12 },
  card: { flex: 1, minHeight: 128, padding: 15, borderRadius: 16, backgroundColor: '#1b1b1f', borderWidth: 1, borderColor: 'rgba(172,95,255,0.22)', justifyContent: 'center', gap: 8, shadowColor: '#8e56ff', shadowOpacity: 0.18, shadowRadius: 14, elevation: 8 },
  battle: { backgroundColor: '#b1265d', borderColor: '#ff4b86', shadowColor: '#FB2C5F', shadowOpacity: 0.6, shadowRadius: 18, elevation: 12 },
  cardTitle: { fontFamily: 'display', color: '#fff', fontSize: 16, fontWeight: '800' },
  cardSubtitle: { color: '#c4bfca', fontSize: 12 },
  groupCard: { flexDirection: 'row', alignItems: 'center', marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: '#0D0D0F', gap: 12 },
  groupIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: '#30253e', alignItems: 'center', justifyContent: 'center' },
  groupCopy: { flex: 1, gap: 4 },
  sectionTitle: { color: '#a9a4b3', fontSize: 12, fontWeight: '700', letterSpacing: 0.7, marginTop: 30, marginBottom: 8 },
  emptyLive: { minHeight: 104, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { color: '#aaa6b4', fontSize: 13 },
  roomList: { gap: 8, paddingBottom: 16 },
  roomRow: { minHeight: 68, borderRadius: 14, backgroundColor: '#0D0D0F', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 10 },
  roomAvatars: { width: 62, height: 44, flexDirection: 'row', alignItems: 'center' },
  roomAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#1A1B1E', borderWidth: 2, borderColor: '#0D0D0F' },
  guestAvatar: { marginLeft: -18 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#fff', fontSize: 16, fontWeight: '900' },
  roomCopy: { flex: 1 },
  roomName: { color: '#fff', fontSize: 13, fontWeight: '800' },
  roomVotes: { color: PINK, fontSize: 12, marginTop: 4, fontWeight: '800' },
  watchButton: { borderRadius: 16, backgroundColor: PINK, paddingHorizontal: 12, paddingVertical: 8 },
  dim: { opacity: 0.6 },
  watchText: { color: '#fff', fontSize: 12, fontWeight: '900' },
});
