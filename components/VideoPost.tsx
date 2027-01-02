import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, FlatList, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Text, TextInput } from './AppText';
import { FistIcon } from './ColorIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Sheet } from './Sheet';
import { supabase } from '../lib/supabase';
import { avatarUrl } from '../lib/avatar';
import type { FeedVideo } from '../lib/feed';
import { formatCount, useVideoActions } from '../lib/videoActions';
import { notInterested } from '../lib/taste';
import { saveVideoToPhone, toast } from '../lib/download';
import { isImageKit } from '../lib/videoSource';

/** "now", "5m", "3h", "2d", "4w", then the date. */
export function timeAgo(iso?: string | null) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  if (s < 2419200) return `${Math.floor(s / 604800)}w`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const videoLink = (item: FeedVideo) => `https://funtok-africa.lovable.app/video/${item.id}`;

/** Shared pieces of a Streamy post: creator row, caption, action row and comments. */
export const P = {
  bg: '#000000', card: '#0D0D0F', secondary: '#1A1B1E', fg: '#F8F8F8', muted: '#97989F',
  primary: '#FB2C5F', accent: '#A37AFF', border: 'rgba(255,255,255,0.10)',
};

export function Avatar({ path, name, size }: { path: string | null | undefined; name: string; size: number }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    if (supabase && path) void avatarUrl(supabase, path).then((u) => { if (alive) setUri(u); }).catch(() => undefined);
    else setUri(null);
    return () => { alive = false; };
  }, [path]);
  return <LinearGradient colors={[P.accent, P.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
    <Text allowFontScaling={false} style={{ color: '#fff', fontFamily: 'display', fontWeight: '700', fontSize: size * 0.4 }}>{(name || '?').charAt(0).toUpperCase()}</Text>
    {uri && !failed && <Image source={{ uri }} onError={() => setFailed(true)} style={StyleSheet.absoluteFill} />}
  </LinearGradient>;
}

function splitCaption(text: string) {
  const tags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  const words = text.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim();
  return { words, tags };
}

/** Big up colour: white until you tap, then orange. */
const GLOW = '#FF8A1F';

/**
 * One-time hint "Tap 👊 to give a Big up". Shown once on this phone, above the first
 * video's Big up button only (many cards are on screen, so the first one to ask wins).
 */
const HINT_KEY = 'funtok.bigUpHint.v1';
let hintOwner: string | null = null;
let hintDone: boolean | null = null;
async function claimHint(id: string) {
  if (hintOwner && hintOwner !== id) return false;
  if (hintDone === null) hintDone = (await AsyncStorage.getItem(HINT_KEY).catch(() => '1')) === '1';
  if (hintDone || (hintOwner && hintOwner !== id)) return false;
  hintOwner = id;
  return true;
}
function finishHint() {
  hintDone = true;
  void AsyncStorage.setItem(HINT_KEY, '1').catch(() => undefined);
}

function BigUpHint({ onClose }: { onClose: () => void }) {
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    const t = setTimeout(onClose, 7000);
    return () => clearTimeout(t);
  }, []);
  return <Animated.View style={[styles.hint, { opacity: fade }]}>
    <Pressable onPress={onClose} style={styles.hintBubble} accessibilityLabel="Tap the fist to give a Big up. Tap to close.">
      <Text allowFontScaling={false} style={styles.hintText}>Tap 👊 to give a Big up</Text>
    </Pressable>
    <View style={styles.hintArrow} />
  </Animated.View>;
}

type Actions = ReturnType<typeof useVideoActions>;

/** Avatar, @username, Follow button, caption and hashtags. */
export function soundOf(item: FeedVideo) {
  const username = item.profiles?.username ?? 'streamy';
  const original = !item.sound_name || item.sound_name === 'Original sound';
  return { label: original ? `original sound · ${username}` : item.sound_name as string, original };
}

export function openSound(item: FeedVideo) {
  const s = soundOf(item);
  router.push({ pathname: '/sound', params: s.original ? { name: s.label, creator: item.user_id } : { name: s.label } });
}

export function PostInfo({ item, userId, a, onDark, lines }: { item: FeedVideo; userId?: string; a: Actions; onDark?: boolean; lines?: number }) {
  const username = item.profiles?.username ?? 'streamy';
  const name = item.profiles?.display_name?.trim() || username;
  const { words, tags } = splitCaption(item.caption ?? '');
  const shadow = onDark ? styles.shadow : null;
  return <View style={styles.info}>
    <View style={styles.creatorRow}>
      <Pressable onPress={a.openProfile} style={styles.creatorTap} accessibilityLabel={`View ${username} profile`}>
        <Avatar path={item.profiles?.avatar_url} name={name} size={36} />
        <View style={{ flexShrink: 1 }}>
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.creator, shadow]}>{name}</Text>
          <View style={styles.eyesRow}><Text allowFontScaling={false} numberOfLines={1} style={[styles.eyes, shadow, { flexShrink: 1 }]}>@{username} · </Text><Feather name="eye" size={11} color={P.muted} /><Text allowFontScaling={false} style={[styles.eyes, shadow]}>{formatCount(item.views_count)} views{item.created_at ? ` · ${timeAgo(item.created_at)}` : ''}</Text></View>
        </View>
      </Pressable>
      {userId !== item.user_id && <Pressable onPress={() => void a.toggleFollow()} style={[styles.follow, a.following && styles.following]} accessibilityLabel={a.following ? `Unfollow ${username}` : `Follow ${username}`}>
        <Text allowFontScaling={false} style={[styles.followText, a.following && { color: P.muted }]}>{a.following ? 'Following' : 'Follow'}</Text>
      </Pressable>}
    </View>
    {!!words && <Text allowFontScaling={false} numberOfLines={lines ?? (onDark ? 2 : 3)} style={[styles.caption, shadow]}>{words}</Text>}
    {tags.length > 0 && <Text allowFontScaling={false} numberOfLines={1} style={[styles.tags, shadow]}>{tags.join(' ')}</Text>}
    {onDark && <Pressable onPress={() => openSound(item)} style={styles.soundRow} hitSlop={6} accessibilityLabel="Open sound">
      <Feather name="music" size={12} color={P.fg} /><Text allowFontScaling={false} numberOfLines={1} style={[styles.soundText, shadow]}>{soundOf(item).label}</Text>
    </Pressable>}
  </View>;
}

/** Big up · Talk · Pass · Keep, a ••• menu, and Chat to message the creator. */
export function ActionRow({ item, userId, a, onComments, onHide }: { item: FeedVideo; userId?: string; a: Actions; onComments: () => void; onHide?: () => void }) {
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const pop = useRef(new Animated.Value(1)).current;
  const [hint, setHint] = useState(false);
  useEffect(() => {
    let alive = true;
    void claimHint(item.id).then((ok) => { if (alive && ok) setHint(true); });
    return () => { alive = false; };
  }, [item.id]);
  const closeHint = () => { if (hint) { setHint(false); finishHint(); } };
  const glow = () => {
    closeHint();
    if (!a.liked) Animated.sequence([Animated.timing(pop, { toValue: 1.35, duration: 110, useNativeDriver: true }), Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true })]).start();
    void a.toggleLike();
  };
  const word = (n: number | null | undefined, w: string) => (n ? formatCount(n) : w);
  const confirmDelete = () => Alert.alert('Delete this video?', 'It will be removed from Streamy for everyone. You can’t undo this.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { void a.deleteVideo().then((ok) => { if (ok) { onHide?.(); toast('Video deleted'); } else Alert.alert('Couldn’t delete', 'Check your internet and try again.'); }); } },
  ]);
  return <View style={styles.actions}>
    {hint && <BigUpHint onClose={closeHint} />}
    <Pressable onPress={glow} style={styles.action} hitSlop={6} accessibilityLabel={a.liked ? 'Take back your Big up' : 'Give a Big up'}>
      <Animated.View style={{ transform: [{ scale: pop }] }}><FistIcon size={25} color={a.liked ? GLOW : P.fg} /></Animated.View>
      <Text allowFontScaling={false} style={[styles.count, a.liked && { color: GLOW }]}>{word(a.likes, 'Big up')}</Text>
    </Pressable>
    <Pressable onPress={onComments} style={styles.action} hitSlop={6} accessibilityLabel="Talk">
      <Feather name="message-circle" size={21} color={P.fg} />
      <Text allowFontScaling={false} style={styles.count}>{word(item.comments_count, 'Talk')}</Text>
    </Pressable>
    <Pressable onPress={() => setShareOpen(true)} style={styles.action} hitSlop={6} accessibilityLabel="Pass it on">
      <Feather name="send" size={19} color={P.fg} />
      <Text allowFontScaling={false} style={styles.count}>{word(item.shares_count, 'Pass')}</Text>
    </Pressable>
    <Pressable onPress={() => void a.toggleSave()} style={styles.action} hitSlop={6} accessibilityLabel={a.saved ? 'Remove from Kept' : 'Keep'}>
      <Feather name="bookmark" size={20} color={a.saved ? P.primary : P.fg} />
      <Text allowFontScaling={false} style={[styles.count, a.saved && { color: P.primary }]}>{a.saved ? 'Kept' : 'Keep'}</Text>
    </Pressable>
    <View style={{ flex: 1 }} />
    <Pressable onPress={() => setMoreOpen(true)} hitSlop={8} style={styles.more} accessibilityLabel="More options">
      <Feather name="more-horizontal" size={20} color={P.fg} />
    </Pressable>
    {userId !== item.user_id && <Pressable onPress={a.chatCreator} style={styles.chat} accessibilityLabel="Chat with creator">
      <Feather name="message-square" size={15} color={P.fg} />
      <Text allowFontScaling={false} style={styles.chatText}>Chat</Text>
    </Pressable>}
    <Sheet visible={shareOpen} title="Pass it on" onClose={() => setShareOpen(false)} options={[
      { label: 'Pass in a Streamy chat', icon: 'send', onPress: a.sendInChat },
      { label: 'Pass outside Streamy', icon: 'share-2', onPress: () => void a.shareOutside() },
    ]} />
    <Sheet visible={moreOpen} title="This video" onClose={() => setMoreOpen(false)} options={[
      ...(isImageKit(item.bunny_video_id) ? [{ label: 'Save to phone', icon: 'download' as const, onPress: () => void saveVideoToPhone(item) }] : []),
      { label: a.saved ? 'Remove from Kept' : 'Keep in Streamy', icon: 'bookmark', onPress: () => void a.toggleSave() },
      { label: 'Copy link', icon: 'link', onPress: () => { void Clipboard.setStringAsync(videoLink(item)).then(() => toast('Link copied')); } },
      { label: 'Pass outside Streamy', icon: 'share-2', onPress: () => void a.shareOutside() },
      { label: 'Open this sound', icon: 'music', onPress: () => openSound(item) },
      { label: 'View creator', icon: 'user', onPress: a.openProfile },
      ...(userId !== item.user_id ? [{ label: 'Not interested', icon: 'eye-off' as const, onPress: () => { void notInterested(item); onHide?.(); toast('You’ll see fewer videos like this'); } }] : []),
      ...(userId && userId === item.user_id ? [{ label: 'Delete video', icon: 'trash-2' as const, danger: true, onPress: () => confirmDelete() }] : []),
    ]} />
  </View>;
}

type Comment = { id: string; text: string; user_id: string; profiles: { username: string; display_name?: string | null } | null };

export function CommentsSheet({ item, userId, visible, onClose }: { item: FeedVideo; userId?: string; visible: boolean; onClose: () => void }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [comment, setComment] = useState('');
  const load = async () => {
    if (!supabase) return;
    const { data } = await supabase.from('comments').select('id,text,user_id,profiles(username,display_name)').eq('video_id', item.id).order('created_at', { ascending: false }).limit(100);
    setComments(((data ?? []) as unknown as Array<Omit<Comment, 'profiles'> & { profiles: Array<Comment['profiles']> | Comment['profiles'] }>).map((row) => ({
      ...row, profiles: Array.isArray(row.profiles) ? row.profiles[0] ?? null : row.profiles,
    })));
  };
  useEffect(() => { if (visible) void load(); }, [visible, item.id]);
  const post = async () => {
    if (!supabase || !userId) { onClose(); router.push('/auth'); return; }
    const text = comment.trim();
    if (!text) return;
    const { error } = await supabase.from('comments').insert({ video_id: item.id, user_id: userId, text: text.slice(0, 500) });
    if (!error) { setComment(''); void load(); }
  };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <Pressable style={styles.backdrop} onPress={onClose} />
    <View style={styles.sheet}>
      <View style={styles.handle} />
      <Text allowFontScaling={false} style={styles.sheetTitle}>Talk · {comments.length}</Text>
      <FlatList data={comments} keyExtractor={(c) => c.id} contentContainerStyle={{ paddingBottom: 12 }}
        ListEmptyComponent={<Text allowFontScaling={false} style={styles.empty}>Start the talk</Text>}
        renderItem={({ item: c }) => <View style={styles.commentRow}><Text allowFontScaling={false} style={styles.commentName}>{c.profiles?.display_name?.trim() || `@${c.profiles?.username ?? 'streamy'}`}</Text><Text allowFontScaling={false} style={styles.commentText}>{c.text}</Text></View>} />
      {item.allow_comments !== false
        ? <View style={styles.composer}><TextInput allowFontScaling={false} value={comment} onChangeText={setComment} placeholder={userId ? 'Say something...' : 'Sign in to talk'} placeholderTextColor={P.muted} style={styles.input} maxLength={500} /><Pressable onPress={() => void post()} style={styles.send}><Text allowFontScaling={false} style={styles.sendText}>Send</Text></Pressable></View>
        : <Text allowFontScaling={false} style={styles.empty}>Talk is turned off for this video</Text>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  shadow: { textShadowColor: 'rgba(0,0,0,0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  info: { gap: 6 },
  creatorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  creatorTap: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  creator: { color: P.fg, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  follow: { height: 28, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: P.border, backgroundColor: 'rgba(255,255,255,0.04)', justifyContent: 'center' },
  following: { backgroundColor: 'transparent' },
  followText: { color: P.fg, fontSize: 13, fontWeight: '600' },
  caption: { color: P.fg, fontSize: 15, lineHeight: 20, marginTop: 2 },
  tags: { color: P.muted, fontSize: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  hint: { position: 'absolute', left: -4, bottom: '100%', marginBottom: 8, zIndex: 20, elevation: 20, alignItems: 'flex-start' },
  hintBubble: { backgroundColor: '#FF8A1F', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  hintText: { color: '#1A0E00', fontFamily: 'body', fontWeight: '700', fontSize: 13 },
  hintArrow: { marginLeft: 14, width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#FF8A1F' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  count: { color: P.fg, fontSize: 14, fontWeight: '600' },
  eyesRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  eyes: { color: P.muted, fontSize: 12 },
  soundRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2, alignSelf: 'flex-start', maxWidth: '85%' },
  soundText: { color: P.fg, fontSize: 13, flexShrink: 1 },
  more: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: P.border, backgroundColor: 'rgba(255,255,255,0.04)' },
  chatText: { color: P.fg, fontSize: 14, fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)' },
  sheet: { height: '60%', backgroundColor: P.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 16, paddingBottom: 8, borderTopWidth: 1, borderColor: P.border },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: P.secondary, marginTop: 10, marginBottom: 6 },
  sheetTitle: { color: P.fg, textAlign: 'center', fontWeight: '700', fontSize: 14, paddingVertical: 8 },
  empty: { color: P.muted, textAlign: 'center', paddingVertical: 30, fontSize: 14 },
  commentRow: { paddingVertical: 8 },
  commentName: { color: P.muted, fontSize: 12, marginBottom: 3 },
  commentText: { color: P.fg, fontSize: 14 },
  composer: { flexDirection: 'row', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: P.border, paddingTop: 10 },
  input: { flex: 1, color: P.fg, backgroundColor: P.secondary, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  send: { backgroundColor: P.primary, borderRadius: 20, paddingHorizontal: 16, justifyContent: 'center' },
  sendText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
