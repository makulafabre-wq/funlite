import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RTCView, type MediaStream } from 'react-native-webrtc';
import { supabase } from '../../lib/supabase';
import { avatarUrl } from '../../lib/avatar';
import { useSession } from '../../lib/session';
import { useFireMedia, type PeerState } from '../../lib/fire-media';

const C = { bg: '#000000', fg: '#F8F8F8', card: '#0D0D0F', secondary: '#1A1B1E', muted: '#97989F', primary: '#FB2C5F', overlay: 'rgba(0,0,0,0.55)' };
type Room = { id: string; mode: string; status: string; host_id: string; guest_id: string | null; host_votes: number; guest_votes: number; started_at: string | null };
type Person = { id: string; username: string; avatar: string | null };

function LivePanel({ person, stream, mine, cameraOff, waitingLabel, state }: { person?: Person; stream?: MediaStream; mine: boolean; cameraOff: boolean; waitingLabel: string; state?: PeerState }) {
  return <View style={styles.panel}>
    {stream && !cameraOff && <RTCView streamURL={stream.toURL()} style={StyleSheet.absoluteFill} objectFit="cover" mirror={mine} zOrder={mine ? 1 : 0} />}
    {cameraOff ? <View style={styles.panelCenter}><Feather name="video-off" size={36} color={C.muted} /></View>
      : !stream && <View style={styles.panelCenter}>
        {person && (person.avatar ? <Image source={{ uri: person.avatar }} style={styles.bigAvatar} /> : <View style={[styles.bigAvatar, styles.avatarFallback]}><Text allowFontScaling={false} style={styles.avatarLetter}>{person.username.charAt(0).toUpperCase()}</Text></View>)}
        <ActivityIndicator color={C.primary} />
        <Text allowFontScaling={false} style={styles.panelHint}>{person ? (state === 'reconnecting' ? 'Reconnecting…' : 'Connecting camera and sound…') : waitingLabel}</Text>
      </View>}
    {stream && !mine && state === 'reconnecting' && <View style={styles.reconnect}><ActivityIndicator color={C.fg} size="small" /><Text allowFontScaling={false} style={styles.reconnectText}>Reconnecting…</Text></View>}
    {person && <View style={styles.nameTag}><Text allowFontScaling={false} numberOfLines={1} style={styles.nameText}>@{person.username}{mine ? ' · You' : ''}</Text></View>}
  </View>;
}

export default function FireRoomScreen() {
  const { id, viewer: viewerParam } = useLocalSearchParams<{ id: string; viewer?: string }>();
  const roomId = String(id ?? '');
  const viewer = viewerParam === '1';
  const insets = useSafeAreaInsets();
  const { userId } = useSession();
  const [room, setRoom] = useState<Room | null>(null);
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [voted, setVoted] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const left = useRef(false);
  const media = useFireMedia(roomId, userId, viewer, !!roomId && room?.status !== 'ended');

  useEffect(() => {
    if (!supabase || !roomId) return;
    const client = supabase;
    let alive = true;
    const load = async () => {
      const { data } = await client.from('live_rooms').select('id,mode,status,host_id,guest_id,host_votes,guest_votes,started_at').eq('id', roomId).maybeSingle();
      if (!alive || !data) return;
      const next = data as Room;
      setRoom(next);
      const ids = [next.host_id, ...(next.guest_id ? [next.guest_id] : [])].filter((uid) => !people[uid]);
      if (!ids.length) return;
      const { data: profiles } = await client.from('profiles').select('id,username,avatar_url').in('id', ids);
      const resolved = await Promise.all((profiles ?? []).map(async (p) => ({ id: p.id as string, username: (p.username as string) || 'creator', avatar: await avatarUrl(client, p.avatar_url as string | null).catch(() => null) })));
      if (alive) setPeople((old) => ({ ...old, ...Object.fromEntries(resolved.map((p) => [p.id, p])) }));
    };
    void load();
    const poll = setInterval(() => void load(), 2000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false; clearInterval(poll); clearInterval(tick);
      if (!left.current) void client.rpc('leave_live', { _room: roomId });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  const leave = async (next?: 'random') => {
    if (busy || !supabase) return;
    setBusy(true);
    left.current = true;
    await supabase.rpc('leave_live', { _room: roomId });
    if (next) {
      const { data, error } = await supabase.rpc('join_live', { _mode: next });
      if (!error && data) { router.replace({ pathname: '/fire/[id]', params: { id: String(data), viewer: '0' } }); return; }
    }
    if (router.canGoBack()) router.back(); else router.replace('/');
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { void leave(); return true; });
    return () => sub.remove();
  });

  const vote = async (side: 'host' | 'guest') => {
    if (!supabase || busy || voted) return;
    setBusy(true);
    const { error } = await supabase.rpc('vote_live', { _room: roomId, _side: side });
    setBusy(false);
    if (error) Alert.alert('Vote not counted', error.message.includes('already voted') ? 'You’ve already voted in this battle.' : 'Voting has closed.');
    else setVoted(true);
  };

  const report = async () => {
    if (!supabase || !userId || !reason.trim() || busy) return;
    setBusy(true);
    const { error } = await supabase.from('fire_reports').insert({ room_id: roomId, reporter_id: userId, reason: reason.trim().slice(0, 1000) });
    setBusy(false);
    if (error) Alert.alert('Report not sent', 'Please try again.');
    else { setReporting(false); setReason(''); Alert.alert('Thanks', 'Your report was sent to the Streamy team.'); }
  };

  const battle = room?.mode === 'battle';
  const waiting = !room || room.status === 'waiting';
  const ended = room?.status === 'ended';
  const secondsLeft = room?.started_at ? Math.max(0, 180 - Math.floor((now - new Date(room.started_at).getTime()) / 1000)) : 180;
  const hostVotes = room?.host_votes ?? 0;
  const guestVotes = room?.guest_votes ?? 0;
  const winner = hostVotes === guestVotes ? 'It’s a draw!' : `@${people[(hostVotes > guestVotes ? room?.host_id : room?.guest_id) ?? '']?.username ?? 'creator'} wins!`;
  const host = room ? people[room.host_id] : undefined;
  const guest = room?.guest_id ? people[room.guest_id] : undefined;
  const otherId = userId === room?.host_id ? room?.guest_id : room?.host_id;
  const chip = waiting ? 'WAITING' : ended ? 'ENDED' : 'LIVE';

  return <View style={styles.page}>
    <LivePanel person={host} stream={room ? media.streams[room.host_id] : undefined} mine={userId === room?.host_id} cameraOff={userId === room?.host_id && !media.camera} waitingLabel="Starting your live…" state={room ? media.peerStates[room.host_id] : undefined} />
    <View style={styles.split} />
    <LivePanel person={guest} stream={room?.guest_id ? media.streams[room.guest_id] : undefined} mine={!!room?.guest_id && userId === room.guest_id} cameraOff={!!room?.guest_id && userId === room.guest_id && !media.camera} waitingLabel={battle ? 'Finding an opponent…' : 'Finding someone new…'} state={room?.guest_id ? media.peerStates[room.guest_id] : undefined} />

    <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
      <View style={[styles.chip, ended && styles.chipEnded]}><Text allowFontScaling={false} style={styles.chipText}>{chip}{battle && !waiting ? ` · ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` : ''}</Text></View>
      <View style={styles.controls}>
        {!viewer && <>
          <Pressable style={styles.control} onPress={media.flip} accessibilityLabel="Flip camera"><MaterialCommunityIcons name="camera-flip-outline" size={20} color={C.fg} /></Pressable>
          <Pressable style={[styles.control, !media.mic && styles.controlOff]} onPress={media.toggleMic} accessibilityLabel={media.mic ? 'Mute microphone' : 'Unmute microphone'}><Feather name={media.mic ? 'mic' : 'mic-off'} size={18} color={C.fg} /></Pressable>
          <Pressable style={[styles.control, !media.camera && styles.controlOff]} onPress={media.toggleCamera} accessibilityLabel={media.camera ? 'Turn camera off' : 'Turn camera on'}><Feather name={media.camera ? 'video' : 'video-off'} size={18} color={C.fg} /></Pressable>
        </>}
        <Pressable style={styles.control} disabled={busy} onPress={() => void leave()} accessibilityLabel="Leave live"><Feather name="x" size={20} color={C.fg} /></Pressable>
      </View>
    </View>
    {!!media.error && <View style={[styles.alert, { top: insets.top + 60 }]}><Text allowFontScaling={false} style={styles.alertText}>{media.error}</Text></View>}

    <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]}>
      {battle && !waiting && <>
        <View style={styles.scoreRow}><Text allowFontScaling={false} style={styles.score}>{hostVotes} 🔥</Text><Text allowFontScaling={false} style={styles.score}>🔥 {guestVotes}</Text></View>
        <View style={styles.scoreBar}><View style={{ flex: Math.max(1, hostVotes), backgroundColor: C.primary }} /><View style={{ flex: Math.max(1, guestVotes), backgroundColor: '#A37AFF' }} /></View>
        {ended || secondsLeft === 0 ? <Text allowFontScaling={false} style={styles.winner}>{winner}</Text>
          : viewer || (userId !== room?.host_id && userId !== room?.guest_id) ? <View style={styles.voteRow}>
            <Pressable disabled={busy || voted} onPress={() => void vote('host')} style={[styles.voteButton, styles.voteHost, (busy || voted) && styles.dim]}><Text allowFontScaling={false} numberOfLines={1} style={styles.voteText}>🔥 @{host?.username ?? 'host'}</Text></Pressable>
            <Pressable disabled={busy || voted} onPress={() => void vote('guest')} style={[styles.voteButton, (busy || voted) && styles.dim]}><Text allowFontScaling={false} numberOfLines={1} style={styles.voteText}>🔥 @{guest?.username ?? 'guest'}</Text></Pressable>
          </View> : <Text allowFontScaling={false} style={styles.hint}>Viewers are voting. Keep the fire going!</Text>}
        {voted && !ended && <Text allowFontScaling={false} style={styles.hint}>Vote counted!</Text>}
      </>}
      <View style={styles.actionRow}>
        <Pressable style={[styles.control, !media.sound && styles.controlOff]} onPress={() => media.setSound(!media.sound)} accessibilityLabel={media.sound ? 'Mute live sound' : 'Turn live sound on'}><Feather name={media.sound ? 'volume-2' : 'volume-x'} size={18} color={C.fg} /></Pressable>
        <Pressable style={styles.control} onPress={() => setReporting(true)} accessibilityLabel="Report live"><Feather name="flag" size={18} color={C.fg} /></Pressable>
        {!battle && !viewer && <>
          <Pressable disabled={!otherId} onPress={() => otherId && router.push({ pathname: '/profile/[id]', params: { id: otherId } })} style={[styles.wide, styles.wideSecondary, !otherId && styles.dim]}><Text allowFontScaling={false} style={styles.wideText}>Profile</Text></Pressable>
          <Pressable disabled={busy} onPress={() => void leave('random')} style={[styles.wide, busy && styles.dim]}><Feather name="skip-forward" size={16} color="#fff" /><Text allowFontScaling={false} style={styles.wideText}>Next</Text></Pressable>
        </>}
      </View>
    </View>

    <Modal visible={reporting} transparent animationType="fade" onRequestClose={() => setReporting(false)}>
      <View style={styles.modalBackdrop}><View style={styles.modalCard}>
        <Text allowFontScaling={false} style={styles.modalTitle}>Report live</Text>
        <TextInput allowFontScaling={false} value={reason} onChangeText={setReason} maxLength={1000} multiline placeholder="What’s wrong?" placeholderTextColor={C.muted} style={styles.modalInput} />
        <View style={styles.modalActions}>
          <Pressable onPress={() => setReporting(false)} style={[styles.wide, styles.wideSecondary]}><Text allowFontScaling={false} style={styles.wideText}>Cancel</Text></Pressable>
          <Pressable disabled={busy || !reason.trim()} onPress={() => void report()} style={[styles.wide, (busy || !reason.trim()) && styles.dim]}><Text allowFontScaling={false} style={styles.wideText}>Send report</Text></Pressable>
        </View>
      </View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  reconnect: { position: 'absolute', alignSelf: 'center', top: '45%', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  reconnectText: { color: '#F8F8F8', fontWeight: '700', fontSize: 13 },
  page: { flex: 1, backgroundColor: C.bg },
  panel: { flex: 1, backgroundColor: C.card, overflow: 'hidden' },
  split: { height: 2, backgroundColor: C.bg },
  panelCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 10 },
  panelHint: { color: C.muted, fontSize: 12 },
  bigAvatar: { width: 72, height: 72, borderRadius: 36 },
  avatarFallback: { backgroundColor: C.secondary, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: C.fg, fontSize: 26, fontWeight: '800' },
  nameTag: { position: 'absolute', left: 10, bottom: 10, maxWidth: '80%', backgroundColor: C.overlay, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  nameText: { color: C.fg, fontSize: 12, fontWeight: '600' },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chip: { backgroundColor: C.primary, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
  chipEnded: { backgroundColor: C.secondary },
  chipText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  controls: { flexDirection: 'row', gap: 6 },
  control: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.overlay, alignItems: 'center', justifyContent: 'center' },
  controlOff: { backgroundColor: '#B3263F' },
  alert: { position: 'absolute', left: 12, right: 12, backgroundColor: C.overlay, borderRadius: 8, padding: 10 },
  alertText: { color: C.fg, fontSize: 12 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingTop: 28, gap: 8, backgroundColor: 'rgba(0,0,0,0.35)' },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between' },
  score: { color: C.fg, fontSize: 14, fontWeight: '700' },
  scoreBar: { height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
  winner: { color: C.fg, fontSize: 18, fontWeight: '800', textAlign: 'center', paddingVertical: 4 },
  voteRow: { flexDirection: 'row', gap: 8 },
  voteButton: { flex: 1, height: 42, borderRadius: 10, backgroundColor: '#5B3FA8', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  voteHost: { backgroundColor: C.primary },
  voteText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  hint: { color: C.muted, fontSize: 12, textAlign: 'center' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wide: { flex: 1, height: 40, borderRadius: 10, backgroundColor: C.primary, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  wideSecondary: { backgroundColor: C.secondary },
  wideText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  dim: { opacity: 0.55 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: C.card, borderRadius: 14, padding: 16, gap: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  modalTitle: { color: C.fg, fontSize: 16, fontWeight: '800' },
  modalInput: { minHeight: 96, color: C.fg, backgroundColor: C.secondary, borderRadius: 10, padding: 12, textAlignVertical: 'top', fontSize: 14 },
  modalActions: { flexDirection: 'row', gap: 8 },
});
