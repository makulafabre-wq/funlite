import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Image, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { cleanMyExpired, deleteStatus, hhmm, markSeen, postStatus, refreshStatuses, savedStatuses, seenStatuses, STATUS_COLORS, type Status } from '../lib/status';
import { isOffline } from '../lib/offline';
import { Sheet } from './Sheet';

const PINK = '#FB2C5F';
export type StatusPerson = { id: string; name: string; avatar: string | null };

function Avatar({ uri, name, size }: { uri: string | null; name: string; size: number }) {
  return uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#26272B' }} />
    : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#2A2B30', alignItems: 'center', justifyContent: 'center' }}><Text allowFontScaling={false} style={{ color: '#F8F8F8', fontWeight: '800', fontSize: size * 0.38 }}>{(name || '?').slice(0, 1).toUpperCase()}</Text></View>;
}

/** Glowing pink-to-purple ring for new statuses, grey for seen ones. */
export function StatusRing({ state, size, children }: { state?: 'new' | 'seen' | null; size: number; children: React.ReactNode }) {
  const box = { width: size + 8, height: size + 8, borderRadius: (size + 8) / 2, alignItems: 'center' as const, justifyContent: 'center' as const };
  if (state === 'new') return <LinearGradient colors={['#FB2C5F', '#C13BFF', '#7C3AED']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={box}>
    <View style={{ width: size + 3, height: size + 3, borderRadius: (size + 3) / 2, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>{children}</View>
  </LinearGradient>;
  return <View style={[box, state === 'seen' && { borderWidth: 2, borderColor: '#4A4B52' }]}>{children}</View>;
}

export type RingMap = Record<string, 'new' | 'seen'>;

/** The status row at the top of Chat: your status first, then people you chat with. */
export function StatusRow({ me, myName, myAvatar, people, viewId, onViewHandled, onRings }: { me: string; myName: string; myAvatar: string | null; people: StatusPerson[]; viewId?: string | null; onViewHandled?: () => void; onRings?: (rings: RingMap) => void }) {
  const [statuses, setStatuses] = useState<Record<string, Status[]>>({});
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [viewing, setViewing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [writing, setWriting] = useState(false);
  const [posting, setPosting] = useState(false);
  const [pending, setPending] = useState<{ uri: string; mime: string } | null>(null);
  const peopleKey = people.map((p) => p.id).join(',');

  const reload = useCallback(async () => {
    setStatuses(await savedStatuses());
    setSeen(await seenStatuses());
    const fresh = await refreshStatuses([me, ...people.map((p) => p.id)]).catch(() => null);
    if (fresh) setStatuses(fresh);
  }, [me, peopleKey]);

  useEffect(() => {
    void reload();
    void cleanMyExpired(me).catch(() => undefined);
    const t = setInterval(() => void reload(), 60_000); // expired ones drop off on their own
    return () => clearInterval(t);
  }, [reload, me]);

  const post = async (input: Parameters<typeof postStatus>[1]) => {
    setPosting(true);
    try { await postStatus(me, input); await reload(); }
    catch (e) { Alert.alert('Status not posted', isOffline(e) ? 'You need internet to post a status.' : 'Please try again.'); }
    finally { setPosting(false); }
  };
  const pick = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: true, aspect: [9, 16] };
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    if ((a.fileSize ?? 0) > 5 * 1024 * 1024) { Alert.alert('Photo too big', 'Pick a photo under 5 MB.'); return; }
    setPending({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
  };

  const mine = statuses[me] ?? [];
  const others = people.filter((p) => (statuses[p.id] ?? []).length);
  const unseen = (id: string) => (statuses[id] ?? []).some((s) => !seen.has(`${s.owner}/${s.name}`));
  const ordered = [...others.filter((p) => unseen(p.id)), ...others.filter((p) => !unseen(p.id))];
  const viewPeople: StatusPerson[] = [{ id: me, name: 'My status', avatar: myAvatar }, ...ordered];

  // Tell the chat list who has a status, so chat rows get the same ring.
  const ringKey = others.map((p) => `${p.id}:${unseen(p.id) ? 1 : 0}`).join(',');
  useEffect(() => { onRings?.(Object.fromEntries(others.map((p) => [p.id, unseen(p.id) ? 'new' : 'seen'])) as RingMap); }, [ringKey]);
  // Tapping a ringed avatar in the chat list opens that person's status here.
  useEffect(() => { if (!viewId) return; if ((statuses[viewId] ?? []).length) setViewing(viewId); onViewHandled?.(); }, [viewId]);

  return <>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      <Pressable style={styles.item} onPress={() => (mine.length ? setViewing(me) : setAdding(true))} onLongPress={() => setAdding(true)}>
        <StatusRing state={mine.length ? 'seen' : null} size={54}><Avatar uri={myAvatar} name={myName} size={54} /></StatusRing>
        <Pressable onPress={() => setAdding(true)} hitSlop={8} style={styles.plus}>{posting ? <ActivityIndicator size={10} color="#fff" /> : <Feather name="plus" size={13} color="#fff" />}</Pressable>
        <Text allowFontScaling={false} numberOfLines={1} style={styles.label}>My status</Text>
      </Pressable>
      {ordered.length === 0 && <>
        <Pressable style={styles.item} onPress={() => setAdding(true)} accessibilityLabel="Add a photo status">
          <View style={styles.ghost}><Feather name="camera" size={20} color="#C9A8FF" /></View>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.label}>Photo</Text>
        </Pressable>
        <Pressable style={styles.item} onPress={() => setWriting(true)} accessibilityLabel="Add a text status">
          <View style={styles.ghost}><Feather name="type" size={20} color="#C9A8FF" /></View>
          <Text allowFontScaling={false} numberOfLines={1} style={styles.label}>Text</Text>
        </Pressable>
        <View style={styles.hint}><Text allowFontScaling={false} style={styles.hintText}>{mine.length ? 'Friends’ statuses show up here' : 'Share a moment.\nGone in 24 hours.'}</Text></View>
      </>}
      {ordered.map((p) => <Pressable key={p.id} style={styles.item} onPress={() => setViewing(p.id)}>
        <StatusRing state={unseen(p.id) ? 'new' : 'seen'} size={54}><Avatar uri={p.avatar} name={p.name} size={54} /></StatusRing>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.label, unseen(p.id) && { color: '#F8F8F8' }]}>{p.name}</Text>
      </Pressable>)}
    </ScrollView>
    <Sheet visible={adding} title="Add to your status · disappears after 24 hours" onClose={() => setAdding(false)} options={[
      { label: 'Camera', icon: 'camera', onPress: () => void pick(true) },
      { label: 'Photo from gallery', icon: 'image', onPress: () => void pick(false) },
      { label: 'Text status', icon: 'type', onPress: () => setWriting(true) },
    ]} />
    {pending && <PhotoComposer uri={pending.uri} onClose={() => setPending(null)} onPost={(caption) => { const p = pending; setPending(null); void post({ photoUri: p.uri, mime: p.mime, text: caption }); }} />}
    <TextComposer visible={writing} onClose={() => setWriting(false)} onPost={(text, color) => { setWriting(false); void post({ text, color }); }} />
    {viewing && <StatusViewer me={me} people={viewPeople} startId={viewing} statuses={statuses} onSeen={(s) => { void markSeen(s); setSeen((old) => new Set(old).add(`${s.owner}/${s.name}`)); }} onDeleted={() => void reload()} onClose={() => setViewing(null)} />}
  </>;
}

function TextComposer({ visible, onClose, onPost }: { visible: boolean; onClose: () => void; onPost: (text: string, color: string) => void }) {
  const [text, setText] = useState('');
  const [color, setColor] = useState(STATUS_COLORS[0]);
  const insets = useSafeAreaInsets();
  useEffect(() => { if (visible) setText(''); }, [visible]);
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView style={[styles.composer, { backgroundColor: color, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]} behavior="height">
      <View style={styles.composerTop}>
        <Pressable onPress={onClose} hitSlop={10}><Feather name="x" size={26} color="#fff" /></Pressable>
        <Pressable onPress={() => setColor(STATUS_COLORS[(STATUS_COLORS.indexOf(color) + 1) % STATUS_COLORS.length])} hitSlop={10} style={styles.palette}><Feather name="droplet" size={20} color="#fff" /></Pressable>
      </View>
      <TextInput allowFontScaling={false} autoFocus multiline maxLength={160} value={text} onChangeText={setText} placeholder="Type a status" placeholderTextColor="rgba(255,255,255,0.6)" style={styles.composerInput} />
      <View style={styles.composerBottom}>
        <Text allowFontScaling={false} style={styles.counter}>{text.length}/160</Text>
        <Pressable disabled={!text.trim()} onPress={() => onPost(text, color)} style={[styles.sendFab, !text.trim() && { opacity: 0.5 }]}><Feather name="send" size={22} color={color} /></Pressable>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function PhotoComposer({ uri, onClose, onPost }: { uri: string; onClose: () => void; onPost: (caption: string) => void }) {
  const [caption, setCaption] = useState('');
  const insets = useSafeAreaInsets();
  return <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: '#000' }}>
      <Image source={{ uri }} style={{ flex: 1 }} resizeMode="contain" />
      <Pressable onPress={onClose} hitSlop={10} style={{ position: 'absolute', top: insets.top + 10, left: 14 }}><Feather name="x" size={28} color="#fff" /></Pressable>
      <View style={[styles.replyRow, { padding: 12, paddingBottom: insets.bottom + 12 }]}>
        <TextInput allowFontScaling={false} value={caption} onChangeText={setCaption} maxLength={120} placeholder="Add a caption…" placeholderTextColor="rgba(255,255,255,0.7)" style={styles.replyInput} />
        <Pressable onPress={() => onPost(caption)} style={styles.replySend}><Feather name="send" size={18} color="#fff" /></Pressable>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const DURATION = 5500;
const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👏'];

/** Full-screen status viewer: tap right for next, left for back, hold to pause, reply or react. */
function StatusViewer({ me, people, startId, statuses, onSeen, onDeleted, onClose }: { me: string; people: StatusPerson[]; startId: string; statuses: Record<string, Status[]>; onSeen: (s: Status) => void; onDeleted: () => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const list = people.filter((p) => (statuses[p.id] ?? []).length);
  const [pi, setPi] = useState(Math.max(0, list.findIndex((p) => p.id === startId)));
  const person = list[pi];
  const items = person ? statuses[person.id] ?? [] : [];
  const [si, setSi] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const progress = useRef(new Animated.Value(0)).current;
  const status = items[si];
  const mine = person?.id === me;

  const next = useCallback(() => {
    if (si + 1 < items.length) setSi(si + 1);
    else if (pi + 1 < list.length) { setPi(pi + 1); setSi(0); }
    else onClose();
  }, [si, items.length, pi, list.length, onClose]);
  const prev = () => { if (si > 0) setSi(si - 1); else if (pi > 0) { setPi(pi - 1); setSi(0); } };

  useEffect(() => { if (status) onSeen(status); }, [status?.name]);
  useEffect(() => {
    if (!status) return;
    progress.setValue(0);
  }, [status?.name]);
  useEffect(() => {
    if (!status || paused || replying || menu) return;
    const anim = Animated.timing(progress, { toValue: 1, duration: DURATION * (1 - (progress as unknown as { _value: number })._value), easing: Easing.linear, useNativeDriver: false });
    anim.start(({ finished }) => { if (finished) next(); });
    return () => anim.stop();
  }, [status?.name, paused, replying, menu, next]);

  if (!person || !status) return null;

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 1600); };
  const sendToOwner = async (text: string) => {
    if (!supabase) return;
    const quote = status.kind === 'text' ? status.text : status.text ? `📷 ${status.text}` : '📷 Photo';
    const { data: cid, error } = await supabase.rpc('start_conversation', { _other: person.id });
    if (error || !cid) { flash(isOffline(error) ? 'You’re offline' : 'Couldn’t send'); return; }
    const { error: e2 } = await supabase.from('messages').insert({ conversation_id: cid as string, sender_id: me, text: `↪ Status: ${quote.slice(0, 80)}\n${text}` });
    flash(e2 ? 'Couldn’t send' : 'Sent');
  };

  return <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <View style={[styles.viewer, status.kind === 'text' && { backgroundColor: status.color }]}>
      {status.kind === 'photo' && <Image source={{ uri: status.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />}
      {status.kind === 'text' && <View style={styles.textWrap}><Text allowFontScaling={false} style={styles.bigText}>{status.text}</Text></View>}
      <View style={styles.tapZones}>
        <Pressable style={{ flex: 1 }} onPress={prev} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
        <Pressable style={{ flex: 2 }} onPress={next} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
      </View>
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <View style={styles.bars}>{items.map((s, i) => <View key={s.name} style={styles.bar}><Animated.View style={[styles.barFill, { width: i < si ? '100%' : i === si ? progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) : '0%' }]} /></View>)}</View>
        <View style={styles.who}>
          <Pressable onPress={onClose} hitSlop={10}><Feather name="arrow-left" size={24} color="#fff" /></Pressable>
          <Avatar uri={person.avatar} name={person.name} size={36} />
          <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.whoName}>{mine ? 'My status' : person.name}</Text><Text allowFontScaling={false} style={styles.whoTime}>{new Date(status.at).toDateString() === new Date().toDateString() ? 'Today' : 'Yesterday'} at {hhmm(status.at)}</Text></View>
          <Pressable onPress={() => setMenu(true)} hitSlop={10}><Feather name="more-vertical" size={22} color="#fff" /></Pressable>
        </View>
      </View>
      {status.kind === 'photo' && !!status.text && <View style={[styles.caption, { bottom: insets.bottom + 92 }]}><Text allowFontScaling={false} style={styles.captionText}>{status.text}</Text></View>}
      {!mine && <KeyboardAvoidingView behavior="padding" style={[styles.replyWrap, { paddingBottom: insets.bottom + 10 }]}>
        {!replying && <View style={styles.reactions}>{REACTIONS.map((r) => <Pressable key={r} hitSlop={6} onPress={() => void sendToOwner(r)}><Text allowFontScaling={false} style={styles.reaction}>{r}</Text></Pressable>)}</View>}
        <View style={styles.replyRow}>
          <TextInput allowFontScaling={false} value={reply} onChangeText={setReply} onFocus={() => setReplying(true)} onBlur={() => setReplying(false)} placeholder="Reply…" placeholderTextColor="rgba(255,255,255,0.7)" style={styles.replyInput} />
          <Pressable disabled={!reply.trim()} onPress={() => { const t = reply.trim(); setReply(''); setReplying(false); void sendToOwner(t); }} style={[styles.replySend, !reply.trim() && { opacity: 0.5 }]}><Feather name="send" size={18} color="#fff" /></Pressable>
        </View>
      </KeyboardAvoidingView>}
      {mine && <View style={[styles.mineInfo, { paddingBottom: insets.bottom + 16 }]}><Feather name="clock" size={14} color="#fff" /><Text allowFontScaling={false} style={styles.mineText}>Disappears at {hhmm(status.at + 24 * 3600 * 1000)}</Text></View>}
      {!!toast && <View style={styles.toast}><Text allowFontScaling={false} style={styles.toastText}>{toast}</Text></View>}
    </View>
    <Sheet visible={menu} onClose={() => setMenu(false)} options={mine ? [
      { label: 'Delete status', icon: 'trash-2', danger: true, onPress: () => Alert.alert('Delete this status?', 'It will be removed for everyone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void deleteStatus(me, status).then(() => { onDeleted(); if (items.length <= 1) onClose(); else next(); }); } }]) },
    ] : [
      { label: 'Reply privately', icon: 'message-circle', onPress: () => setReplying(true) },
      { label: 'Send ❤️', icon: 'heart', onPress: () => void sendToOwner('❤️') },
    ]} />
  </Modal>;
}

const styles = StyleSheet.create({
  row: { gap: 14, paddingHorizontal: 14, paddingVertical: 12 },
  ghost: { width: 62, height: 62, borderRadius: 31, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(163,122,255,0.55)', backgroundColor: 'rgba(124,58,237,0.08)', alignItems: 'center', justifyContent: 'center' },
  hint: { justifyContent: 'center', height: 62 },
  hintText: { color: '#97989F', fontSize: 12, lineHeight: 17 },
  item: { width: 64, alignItems: 'center', gap: 5 },
  ring: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
  ringNew: { borderWidth: 2.5, borderColor: PINK },
  ringSeen: { borderWidth: 2, borderColor: '#4A4B52' },
  ringNone: { borderWidth: 1, borderColor: 'transparent' },
  plus: { position: 'absolute', top: 44, right: -1, width: 22, height: 22, borderRadius: 11, backgroundColor: PINK, borderWidth: 2, borderColor: '#000', alignItems: 'center', justifyContent: 'center' },
  label: { color: '#97989F', fontSize: 11, maxWidth: 64 },
  invite: { width: 236, height: 82, borderRadius: 16, backgroundColor: '#1C282E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'space-between' },
  inviteTitle: { color: '#F8F8F8', fontSize: 14, fontWeight: '700', fontFamily: 'display' },
  inviteSub: { color: '#97989F', fontSize: 11, marginTop: -2 },
  inviteButtons: { flexDirection: 'row', gap: 8 },
  inviteButton: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 12, borderRadius: 13 },
  invitePhoto: { backgroundColor: PINK },
  inviteText: { backgroundColor: '#045B48' },
  inviteButtonText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  composer: { flex: 1, paddingHorizontal: 18 },
  composerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  palette: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.2)', alignItems: 'center', justifyContent: 'center' },
  composerInput: { flex: 1, color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center', textAlignVertical: 'center' },
  composerBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  counter: { color: 'rgba(255,255,255,0.75)', fontSize: 12 },
  sendFab: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, backgroundColor: '#000' },
  textWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  bigText: { color: '#fff', fontSize: 30, fontWeight: '800', textAlign: 'center' },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 10, backgroundColor: 'rgba(0,0,0,0.18)' },
  bars: { flexDirection: 'row', gap: 4, marginBottom: 10 },
  bar: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: '#fff' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 8 },
  whoName: { color: '#fff', fontWeight: '800', fontSize: 15 },
  whoTime: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
  caption: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: 'rgba(0,0,0,0.45)' },
  captionText: { color: '#fff', fontSize: 15, textAlign: 'center' },
  replyWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, gap: 10 },
  reactions: { flexDirection: 'row', justifyContent: 'space-around' },
  reaction: { fontSize: 28 },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  replyInput: { flex: 1, color: '#fff', borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: 'rgba(0,0,0,0.3)' },
  replySend: { width: 44, height: 44, borderRadius: 22, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  mineInfo: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  mineText: { color: '#fff', fontSize: 13 },
  toast: { position: 'absolute', alignSelf: 'center', top: '45%', backgroundColor: 'rgba(0,0,0,0.75)', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20 },
  toastText: { color: '#fff', fontWeight: '700' },
});
