import { cachedStorageUrl } from '../../lib/imageCache';
import { prefetchChats } from '../../lib/messageCache';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, BackHandler, FlatList, PanResponder, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { BrandLogo } from '../../components/BrandLogo';
import { useSession } from '../../lib/session';
import { isOffline, readCache, writeCache } from '../../lib/offline';
import { setOpenConversation } from '../../lib/notifications';
import { avatarUrl } from '../../lib/avatar';
import { toggle, updatePrefs, useChatPrefs } from '../../lib/chat-prefs';
import { hhmm } from '../../lib/status';
import { Sheet, type SheetOption } from '../../components/Sheet';
import { StatusRing, StatusRow, type RingMap } from '../../components/Statuses';
import { Prompt } from '../../components/Prompt';
import { AddContact } from '../../components/AddContact';
import { accountFriends, addContact, findFriends, openPhoneSettings, savedFriends, type Friend } from '../../lib/contacts';
import { myPhone, normalizePhone, savePhone, showPhone } from '../../lib/phone';
import { PhotoViewer } from '../../components/PhotoViewer';
import { openFileNatively } from '../../lib/media';
import { EmojiPanel, LocationCard, VoicePlayer, VoiceRecorder, currentLocationText, parseLocation, pickDocument, uploadChatFile } from '../../components/ChatExtras';

const PINK = '#FB2C5F';
const FG = '#F8F8F8';
const MUTED = '#97989F';
const ONLINE = '#40CC6D';
const TICK_READ = '#51BFEE';
const PURPLE = '#7C3AED';
const MAX_PINS = 3;

type Conversation = { id: string; last_message: string; last_at: string; other_id: string; name: string; username: string; avatar: string | null; unread: number; otherReadAt: string | null; otherTypingAt: string | null; onlineUntil: string | null; lastSeenAt: string | null; lastFromMe?: boolean; lastPreview?: string };
type Message = { pending?: boolean; failed?: boolean; kind?: 'text' | 'photo' | 'voice' | 'file'; localUri?: string; mime?: string; id: string; sender_id: string; text: string | null; created_at: string; image_url?: string | null; audio_url?: string | null; file_url?: string | null; file_name?: string | null; video_share_id?: string | null; video_row_id?: string | null };

/* ---------- time, in 24-hour clock ---------- */
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
function listTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso); const now = new Date(); const y = new Date(); y.setDate(y.getDate() - 1);
  if (sameDay(d, now)) return hhmm(d.getTime());
  if (sameDay(d, y)) return 'Yesterday';
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString([], { weekday: 'short' });
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}
function dayLabel(iso: string) {
  const d = new Date(iso); const y = new Date(); y.setDate(y.getDate() - 1);
  if (sameDay(d, new Date())) return 'Today';
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
}
const isOnline = (c?: Conversation) => !!c?.onlineUntil && new Date(c.onlineUntil).getTime() > Date.now();
const isTyping = (c?: Conversation) => !!c?.otherTypingAt && Date.now() - new Date(c.otherTypingAt).getTime() < 6000;
function presenceLine(c?: Conversation) {
  if (!c) return '';
  if (isTyping(c)) return 'typing…';
  if (isOnline(c)) return 'online';
  if (!c.lastSeenAt) return '';
  const d = new Date(c.lastSeenAt); const y = new Date(); y.setDate(y.getDate() - 1);
  if (sameDay(d, new Date())) return `last seen today at ${hhmm(d.getTime())}`;
  if (sameDay(d, y)) return `last seen yesterday at ${hhmm(d.getTime())}`;
  return `last seen ${listTime(c.lastSeenAt)} at ${hhmm(d.getTime())}`;
}
function preview(m: Partial<Message> & { text?: string | null }) {
  const t = (m.text ?? '').replace(/^↪ [^\n]*\n/, '').trim();
  if (t.startsWith('📍 Location\n')) return '📍 Location';
  if (t) return t;
  if (m.image_url) return '📷 Photo';
  if (m.audio_url) return '🎤 Voice message';
  if (m.video_share_id) return '🎬 Streamy video';
  if (m.file_url) return `📎 ${m.file_name || 'File'}`;
  return '';
}

function Avatar({ uri, name, size = 50, online = false }: { uri: string | null; name: string; size?: number; online?: boolean }) {
  return <View>
    {uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#26272B' }} />
      : <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#2A2B30', alignItems: 'center', justifyContent: 'center' }}><Text allowFontScaling={false} style={{ color: FG, fontWeight: '800', fontSize: size * 0.38 }}>{(name || '?').slice(0, 1).toUpperCase()}</Text></View>}
    {online && <View style={[styles.onlineDot, { width: size * 0.26, height: size * 0.26, borderRadius: size * 0.13 }]} />}
  </View>;
}

const signedCache = new Map<string, string>();
function useSigned(path?: string | null, keep = true) {
  // Photos and voice notes are saved on the phone after the first load, so they show offline.
  // Documents (up to 50 MB) are not, so they don't use up data until someone opens them.
  const [url, setUrl] = useState<string | null>(path && /^https?:|^file:/.test(path) ? path : signedCache.get(path ?? '') ?? null);
  useEffect(() => {
    if (!path || url || !supabase) return;
    const client = supabase;
    const get = keep ? cachedStorageUrl(client, 'chat-media', path, 3600) : client.storage.from('chat-media').createSignedUrl(path, 3600).then(({ data }) => data?.signedUrl ?? null);
    void get.then((u) => { if (u) { signedCache.set(path, u); setUrl(u); } });
  }, [path]);
  return url;
}

export default function ChatScreen() {
  const { conversation: requested, user: requestedUser, video: requestedVideo, videoRow: requestedVideoRow } = useLocalSearchParams<{ conversation?: string; user?: string; video?: string; videoRow?: string }>();
  const { userId: me, ready } = useSession();
  const prefs = useChatPrefs(me ?? '');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string | null>(requested ?? null);
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [filter, setFilter] = useState<'All' | 'Unread' | 'Pinned' | 'Archived'>('All');
  const [rings, setRings] = useState<RingMap>({});
  const [viewStatus, setViewStatus] = useState<string | null>(null);
  const openSwipe = useRef<(() => void) | null>(null);
  const [rowMenu, setRowMenu] = useState<Conversation | null>(null);
  const [myInfo, setMyInfo] = useState<{ name: string; avatar: string | null }>({ name: '', avatar: null });
  const navigation = useNavigation();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [phone, setPhone] = useState<string | null | undefined>(undefined); // undefined = not known yet
  const [askPhone, setAskPhone] = useState(false);
  const [finding, setFinding] = useState('');
  const [newContact, setNewContact] = useState(false);

  useEffect(() => { navigation.setOptions({ tabBarStyle: selected ? { display: 'none' } : undefined }); }, [navigation, selected]);
  useEffect(() => { setOpenConversation(selected); return () => setOpenConversation(null); }, [selected]);
  useEffect(() => { if (requested) setSelected(requested); }, [requested]);

  const load = useCallback(async () => {
    if (!supabase || !me) return;
    const client = supabase;
    const { data: memberships, error } = await client.from('conversation_members').select('conversation_id').eq('user_id', me);
    if (error) throw error;
    const ids = (memberships ?? []).map((m) => m.conversation_id);
    const { data: meRow } = await client.from('profiles').select('username,display_name,chat_display_name,chat_avatar_url,avatar_url').eq('id', me).maybeSingle();
    if (meRow) setMyInfo({ name: meRow.chat_display_name || meRow.display_name || meRow.username, avatar: await avatarUrl(client, meRow.chat_avatar_url || meRow.avatar_url).catch(() => null) });
    if (!ids.length) { setConversations([]); writeCache(`chats2:${me}`, []); return; }
    const [{ data: members }, { data: convos }] = await Promise.all([
      client.from('conversation_members').select('conversation_id,user_id,unread,last_read_at,typing_at').in('conversation_id', ids),
      client.from('conversations').select('id,last_message,last_at').in('id', ids),
    ]);
    const { data: latest } = await client.from('messages').select('conversation_id,sender_id,created_at,text,image_url,audio_url,file_url,file_name,video_share_id').in('conversation_id', ids).order('created_at', { ascending: false }).limit(Math.min(1000, ids.length * 25));
    const lastBy: Record<string, Message & { conversation_id: string }> = {};
    for (const m of (latest ?? []) as Array<Message & { conversation_id: string }>) if (!lastBy[m.conversation_id]) lastBy[m.conversation_id] = m;
    const otherIds = [...new Set((members ?? []).filter((m) => m.user_id !== me).map((m) => m.user_id))];
    const { data: people } = otherIds.length ? await client.from('profiles').select('id,username,display_name,chat_display_name,chat_avatar_url,avatar_url,chat_last_seen_at,chat_online_until').in('id', otherIds) : { data: [] };
    const byId = Object.fromEntries((people ?? []).map((p) => [p.id, p]));
    const avatars = Object.fromEntries(await Promise.all(otherIds.map(async (id) => [id, await avatarUrl(client, byId[id]?.chat_avatar_url || byId[id]?.avatar_url).catch(() => null)] as const)));
    const list: Conversation[] = (convos ?? []).map((c) => {
      const mine = (members ?? []).find((m) => m.conversation_id === c.id && m.user_id === me);
      const other = (members ?? []).find((m) => m.conversation_id === c.id && m.user_id !== me);
      const p = other ? byId[other.user_id] : undefined;
      return { id: c.id, last_message: c.last_message ?? '', last_at: c.last_at ?? '', other_id: other?.user_id ?? '', name: p?.chat_display_name || p?.display_name || p?.username || 'Streamy friend', username: p?.username ?? '', avatar: other ? avatars[other.user_id] ?? null : null, unread: mine?.unread ?? 0, otherReadAt: other?.last_read_at ?? null, otherTypingAt: other?.typing_at ?? null, onlineUntil: p?.chat_online_until ?? null, lastSeenAt: p?.chat_last_seen_at ?? null, lastFromMe: lastBy[c.id] ? lastBy[c.id].sender_id === me : undefined, lastPreview: lastBy[c.id] ? preview(lastBy[c.id]) : undefined };
    }).sort((a, b) => (b.last_at ?? '').localeCompare(a.last_at ?? ''));
    setConversations(list);
    writeCache(`chats2:${me}`, list.map((c) => ({ ...c, avatar: c.avatar && /^(https?|file):/.test(c.avatar) ? c.avatar : null })));
    void prefetchChats(client, ids).catch(() => undefined); // every chat readable offline
  }, [me]);

  useEffect(() => {
    if (!ready) return;
    if (!me) { setBusy(false); return; }
    let alive = true;
    void (async () => {
      const saved = await readCache<Conversation[]>(`chats2:${me}`);
      if (saved && alive) { setConversations(saved); setBusy(false); }
      void savedFriends(me).then((f) => { if (alive && f.length) setFriends(f); });
      void accountFriends(me).then((f) => { if (alive) setFriends(f); }).catch(() => undefined);
      void myPhone(me).then((p) => { if (alive) setPhone(p); }).catch(() => undefined);
      if (requestedUser && requestedUser !== me && supabase) {
        const { data: id } = await supabase.rpc('start_conversation', { _other: requestedUser });
        if (id && alive) setSelected(id as string);
      }
      try { await load(); if (alive) setNote(''); } catch (e) { if (alive) setNote(isOffline(e) ? 'You’re offline. Showing saved chats.' : 'Couldn’t refresh chats.'); }
      if (alive) setBusy(false);
    })();
    if (!supabase) return;
    const client = supabase;
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(t); t = setTimeout(() => void load().catch(() => undefined), 400); };
    const channel = client.channel(`chat-list-${me}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_members' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, soon)
      .subscribe();
    const presence = setInterval(soon, 30_000);
    return () => { alive = false; clearTimeout(t); clearInterval(presence); void client.removeChannel(channel); };
  }, [ready, me, requestedUser, load]);

  // Share a video into a chat (from the feed's share button).
  const sharedKeys = useRef(new Set<string>());
  useEffect(() => {
    if (!selected || !supabase || !requestedVideo || !me) return;
    const key = `${selected}:${requestedVideo}`;
    if (sharedKeys.current.has(key)) return;
    sharedKeys.current.add(key);
    void supabase.from('messages').insert({ conversation_id: selected, sender_id: me, text: '', video_share_id: requestedVideo, video_row_id: requestedVideoRow || null }).then(({ error }) => { if (error) sharedKeys.current.delete(key); });
  }, [selected, requestedVideo, requestedVideoRow, me]);

  const startChat = async () => {
    if (!supabase) return;
    const typed = newName.trim();
    if (!typed) return;
    let person: { id: string } | null = null;
    if (/^[+\d][\d\s()-]{6,}$/.test(typed)) {
      const { data: id } = await supabase.rpc('find_user_by_phone', { _phone: normalizePhone(typed) ?? typed });
      if (!id) { setNote('No Streamy account has that number yet.'); return; }
      person = { id: id as string };
    } else {
      const { data } = await supabase.from('profiles').select('id').ilike('username', typed.replace(/^@/, '')).maybeSingle();
      person = data;
    }
    if (!person) { setNote('No Streamy user with that username.'); return; }
    const { data: id, error } = await supabase.rpc('start_conversation', { _other: person.id });
    if (error || !id) { setNote(isOffline(error) ? 'You need internet to start a new chat.' : 'Couldn’t start that chat.'); return; }
    setNewName(''); setAdding(false); setNote(''); setSelected(id as string); void load().catch(() => undefined);
  };

  const friendName = useMemo(() => Object.fromEntries(friends.map((f) => [f.id, f.contactName])), [friends]);
  const chatWith = useMemo(() => new Set(conversations.map((c) => c.other_id)), [conversations]);
  const newFriends = friends.filter((f) => !chatWith.has(f.id) && !prefs.blocked.includes(f.id));

  const addPhone = async (text: string) => {
    if (!me || !text) return;
    const r = await savePhone(me, text);
    if (r.ok) { setPhone(r.phone); setNote(`Saved ${showPhone(r.phone)}. Friends who have your number can find you now.`); setTimeout(() => setNote(''), 3500); }
    else Alert.alert('Couldn’t save your number', r.message);
  };

  const findContacts = async () => {
    if (!me || finding) return;
    setFinding('Looking through your contacts…');
    try {
      const r = await findFriends(me, (done, total) => setFinding(`Checking contacts… ${Math.round((done / Math.max(total, 1)) * 100)}%`));
      if (!r.ok) {
        if (r.reason === 'blocked') Alert.alert('Allow contacts', 'Turn on Contacts for Streamy in your phone settings, then try again.', [{ text: 'Not now', style: 'cancel' }, { text: 'Open settings', onPress: openPhoneSettings }]);
        else if (r.reason === 'offline') Alert.alert('You’re offline', 'Connect to the internet to find your friends.');
        return;
      }
      setFriends(r.friends);
      const fresh = r.friends.filter((f) => !chatWith.has(f.id)).length;
      setNote(r.friends.length ? `${r.friends.length} of your contacts ${r.friends.length === 1 ? 'is' : 'are'} on Streamy${fresh ? '. Tap one below to chat.' : '.'}` : 'None of your contacts are on Streamy yet. Invite them!');
      setTimeout(() => setNote(''), 5000);
    } catch { Alert.alert('Couldn’t read contacts', 'Please try again.'); }
    finally { setFinding(''); }
  };

  const chatFriend = async (f: Friend) => {
    if (!supabase) return;
    const { data: id, error } = await supabase.rpc('start_conversation', { _other: f.id });
    if (error || !id) { setNote(isOffline(error) ? 'You need internet to start a new chat.' : 'Couldn’t start that chat.'); return; }
    setSelected(id as string); void load().catch(() => undefined);
  };

  const saveContact = async (name: string, number: string): Promise<string | null> => {
    if (!me) return 'Please sign in first.';
    const r = await addContact(me, name, number);
    if (!r.ok) {
      if (r.notOnStreamy) { setNewContact(false); Alert.alert('Not on Streamy yet', 'Invite them so you can chat.', [{ text: 'Not now', style: 'cancel' }, { text: 'Invite', onPress: inviteFriends }]); return null; }
      return r.message;
    }
    setFriends(r.friends); setAdding(false); setNewName('');
    void chatFriend(r.friend);
    return null;
  };

  const inviteFriends = () => void Share.share({ message: 'Chat with me on Streamy! Download it here: https://github.com/makulafabre-wq/funlite/releases/latest/download/Streamy.apk' });

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations
      .filter((c) => !prefs.blocked.includes(c.other_id) || filter === 'Archived')
      .filter((c) => (filter === 'Archived' ? prefs.archived.includes(c.id) : !prefs.archived.includes(c.id)))
      .filter((c) => (filter === 'Unread' ? c.unread > 0 : filter === 'Pinned' ? prefs.pinned.includes(c.id) : true))
      .filter((c) => !q || `${prefs.names[c.other_id] ?? ''} ${friendName[c.other_id] ?? ''} ${c.name} ${c.username} ${c.last_message}`.toLowerCase().includes(q))
      .sort((a, b) => Number(prefs.pinned.includes(b.id)) - Number(prefs.pinned.includes(a.id)));
  }, [conversations, prefs, filter, search, friendName]);

  const open = conversations.find((c) => c.id === selected);
  if (selected && me) return <Thread key={selected} cid={selected} me={me} convo={open} onBack={() => { setSelected(null); void load().catch(() => undefined); }} />;

  const togglePin = (c: Conversation) => {
    if (!me) return;
    if (!prefs.pinned.includes(c.id) && prefs.pinned.length >= MAX_PINS) { setNote(`You can pin up to ${MAX_PINS} chats.`); setTimeout(() => setNote(''), 2200); return; }
    updatePrefs(me, (p) => ({ ...p, pinned: toggle(p.pinned, c.id) }));
  };
  const toggleMute = (c: Conversation) => me && updatePrefs(me, (p) => ({ ...p, muted: toggle(p.muted, c.other_id) }));
  const toggleArchive = (c: Conversation) => me && updatePrefs(me, (p) => ({ ...p, archived: toggle(p.archived, c.id), pinned: p.pinned.filter((x) => x !== c.id) }));
  const markRead = (c: Conversation) => void supabase?.rpc('mark_read', { _cid: c.id }).then(() => load());
  const rowOptions = (c: Conversation): SheetOption[] => !me ? [] : [
    { label: prefs.pinned.includes(c.id) ? 'Unpin chat' : 'Pin chat', icon: 'bookmark', onPress: () => togglePin(c) },
    { label: prefs.muted.includes(c.other_id) ? 'Unmute notifications' : 'Mute notifications', icon: prefs.muted.includes(c.other_id) ? 'bell' : 'bell-off', onPress: () => updatePrefs(me, (p) => ({ ...p, muted: toggle(p.muted, c.other_id) })) },
    { label: prefs.archived.includes(c.id) ? 'Unarchive chat' : 'Archive chat', icon: 'archive', onPress: () => updatePrefs(me, (p) => ({ ...p, archived: toggle(p.archived, c.id) })) },
    { label: c.unread ? 'Mark as read' : 'View contact', icon: c.unread ? 'check-circle' : 'user', onPress: () => (c.unread ? void supabase?.rpc('mark_read', { _cid: c.id }).then(() => load()) : router.push({ pathname: '/profile/[id]', params: { id: c.other_id } })) },
    { label: 'Clear chat on this phone', icon: 'trash', danger: true, onPress: () => Alert.alert('Clear this chat?', 'Messages are removed from this phone only.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => updatePrefs(me, (p) => ({ ...p, cleared: { ...p.cleared, [c.id]: new Date().toISOString() } })) }]) },
  ];

  return <SafeAreaView style={styles.page} edges={['top']}>
    <LinearGradient pointerEvents="none" colors={['rgba(124,58,237,0.28)', 'rgba(251,44,95,0.06)', 'rgba(0,0,0,0)']} style={styles.glow} />
    <View style={styles.header}>
      <BrandLogo size="small" />
      <View style={styles.sideSwitch}><Pressable hitSlop={8} onPress={() => router.navigate('/')}><Text allowFontScaling={false} style={styles.sideLabel}>FUN</Text></Pressable><View style={styles.switchDivider} /><Text allowFontScaling={false} style={styles.selectedSide}>CHAT</Text></View>
      <View style={styles.headerActions}>
        <Pressable onPress={() => setSearchOpen((v) => !v)} style={styles.iconButton}><Feather name="search" size={21} color={FG} /></Pressable>
      </View>
    </View>
    {busy ? <ActivityIndicator color={PINK} style={{ flex: 1 }} /> : !me ? <View style={styles.empty}><Feather name="message-circle" size={38} color={MUTED} /><Text allowFontScaling={false} style={styles.emptyTitle}>Sign in to chat</Text><Text allowFontScaling={false} style={styles.subtitle}>Your Chat Side conversations live here.</Text><Pressable onPress={() => router.push('/auth')} style={styles.cta}><Text allowFontScaling={false} style={styles.ctaText}>Sign in</Text></Pressable></View> : <View style={{ flex: 1 }}>
      <FlatList
        data={visible}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={<>
          {searchOpen && <View style={styles.searchWrap}><Feather name="search" size={16} color={MUTED} /><TextInput allowFontScaling={false} autoFocus value={search} onChangeText={setSearch} placeholder="Search chats and messages" placeholderTextColor={MUTED} style={styles.searchInput} /></View>}
          <StatusRow me={me} myName={myInfo.name} myAvatar={myInfo.avatar} people={conversations.filter((c) => c.other_id && !prefs.blocked.includes(c.other_id)).map((c) => ({ id: c.other_id, name: prefs.names[c.other_id] || c.name, avatar: c.avatar }))} viewId={viewStatus} onViewHandled={() => setViewStatus(null)} onRings={setRings} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>{(['All', 'Unread', 'Pinned', 'Archived'] as const).map((f) => {
            const count = f === 'Unread' ? conversations.filter((c) => c.unread > 0 && !prefs.archived.includes(c.id)).length : f === 'Archived' ? prefs.archived.length : 0;
            return <Pressable key={f} onPress={() => setFilter(f)} style={[styles.filterChip, filter === f && styles.filterChipActive]}><Text allowFontScaling={false} style={[styles.filterLabel, filter === f && styles.filterLabelActive]}>{f}{count ? ` ${count}` : ''}</Text></Pressable>;
          })}</ScrollView>
          {filter === 'All' && phone === null && <Pressable onPress={() => setAskPhone(true)} style={styles.contactCard}>
            <View style={styles.contactIcon}><Feather name="phone" size={18} color={PINK} /></View>
            <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.contactTitle}>Add your phone number</Text><Text allowFontScaling={false} style={styles.contactHint}>So friends who have your number find you here.</Text></View>
            <Feather name="chevron-right" size={20} color={MUTED} />
          </Pressable>}
          {filter === 'All' && <Pressable disabled={!!finding} onPress={() => void findContacts()} style={styles.contactCard} accessibilityLabel="Find friends from your contacts">
            <LinearGradient colors={[PINK, '#C13BFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.contactIconFilled}><Feather name="users" size={18} color="#fff" /></LinearGradient>
            <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.contactTitle}>{friends.length ? 'Refresh contacts' : 'Find friends from contacts'}</Text><Text allowFontScaling={false} style={styles.contactHint}>{finding || (friends.length ? `${friends.length} contact${friends.length === 1 ? '' : 's'} on Streamy` : 'See who in your phone is on Streamy')}</Text></View>
            {finding ? <ActivityIndicator color={PINK} size="small" /> : <Feather name="refresh-cw" size={17} color={MUTED} />}
          </Pressable>}
          {adding && <View style={styles.newChat}><TextInput allowFontScaling={false} autoFocus value={newName} onChangeText={setNewName} onSubmitEditing={() => void startChat()} placeholder="Username or phone number" placeholderTextColor={MUTED} autoCapitalize="none" style={styles.newInput} /><Pressable style={styles.goButton} onPress={() => void startChat()}><Feather name="arrow-right" size={20} color="#fff" /></Pressable></View>}
          {adding && <Pressable onPress={() => setNewContact(true)} style={styles.contactCard}>
            <View style={styles.contactIcon}><Feather name="user-plus" size={18} color={PINK} /></View>
            <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.contactTitle}>New contact</Text><Text allowFontScaling={false} style={styles.contactHint}>Add someone with their Streamy phone number</Text></View>
            <Feather name="chevron-right" size={20} color={MUTED} />
          </Pressable>}
          {!!note && <Text allowFontScaling={false} style={styles.note}>{note}</Text>}
        </>}
        ListFooterComponent={filter === 'All' && newFriends.length ? <View style={{ paddingBottom: 100 }}>
          <Text allowFontScaling={false} style={styles.sectionLabel}>CONTACTS ON STREAMY</Text>
          {newFriends.map((f) => <Pressable key={f.id} style={styles.row} android_ripple={{ color: 'rgba(255,255,255,0.05)' }} onPress={() => void chatFriend(f)}>
            <Avatar uri={f.avatar} name={f.contactName || f.name} />
            <View style={{ flex: 1, minWidth: 0 }}><Text allowFontScaling={false} numberOfLines={1} style={styles.name}>{f.contactName || f.name}</Text><Text allowFontScaling={false} numberOfLines={1} style={styles.last}>{f.contactName && f.contactName !== f.name ? `${f.name} · ` : ''}@{f.username}</Text></View>
            <View style={styles.sayHi}><Text allowFontScaling={false} style={styles.sayHiText}>Chat</Text></View>
          </Pressable>)}
          <Pressable onPress={inviteFriends} style={styles.inviteRow}><Feather name="share-2" size={16} color={PINK} /><Text allowFontScaling={false} style={styles.inviteText}>Invite friends to Streamy</Text></Pressable>
        </View> : filter === 'All' && friends.length === 0 && conversations.length > 0 ? <Pressable onPress={inviteFriends} style={[styles.inviteRow, { marginBottom: 100 }]}><Feather name="share-2" size={16} color={PINK} /><Text allowFontScaling={false} style={styles.inviteText}>Invite friends to Streamy</Text></Pressable> : <View style={{ height: 100 }} />}
        ListEmptyComponent={<View style={styles.emptyList}><Text allowFontScaling={false} style={styles.emptyTitle}>{filter === 'All' ? 'No chats yet' : `No ${filter.toLowerCase()} chats`}</Text>{filter === 'All' && <Text allowFontScaling={false} style={styles.subtitle}>Find friends from your contacts above, or tap the pink button to message someone by username.</Text>}</View>}
        renderItem={({ item: c }) => {
          const name = prefs.names[c.other_id] || friendName[c.other_id] || c.name;
          const typing = isTyping(c);
          const cleared = prefs.cleared[c.id] && c.last_at <= prefs.cleared[c.id];
          const pinned = prefs.pinned.includes(c.id);
          const muted = prefs.muted.includes(c.other_id);
          const unread = c.unread > 0;
          const read = !!c.otherReadAt && !!c.last_at && c.otherReadAt >= c.last_at;
          const text = cleared ? '' : (c.lastPreview || (c.last_message || '').replace(/^↪ [^\n]*\n/, '')) || `@${c.username}`;
          const ring = rings[c.other_id];
          return <SwipeRow
            openRef={openSwipe}
            left={{ label: pinned ? 'Unpin' : 'Pin', icon: pinned ? 'pin-off' : 'pin', color: PINK, onPress: () => togglePin(c) }}
            right={[
              { label: muted ? 'Unmute' : 'Mute', icon: muted ? 'bell-ring-outline' : 'bell-off-outline', color: '#3A3B42', onPress: () => toggleMute(c) },
              { label: prefs.archived.includes(c.id) ? 'Unarchive' : 'Archive', icon: 'archive-arrow-down-outline', color: PURPLE, onPress: () => toggleArchive(c) },
            ]}>
            <Pressable style={[styles.row, pinned && styles.rowPinned]} android_ripple={{ color: 'rgba(255,255,255,0.05)' }} onPress={() => setSelected(c.id)} onLongPress={() => setRowMenu(c)}>
              <Pressable onPress={() => (ring ? setViewStatus(c.other_id) : router.push({ pathname: '/profile/[id]', params: { id: c.other_id } }))} accessibilityLabel={ring ? `View ${name}'s status` : `View ${name}`}>
                <StatusRing state={ring} size={50}><Avatar uri={c.avatar} name={name} online={isOnline(c)} /></StatusRing>
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.rowTop}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.name, unread && styles.nameUnread]}>{name}</Text>
                  <Text allowFontScaling={false} style={[styles.time, unread && !muted && styles.timeUnread]}>{listTime(c.last_at)}</Text>
                </View>
                <View style={styles.rowTop}>
                  <View style={styles.lastWrap}>
                    {!typing && !cleared && c.lastFromMe && <Text allowFontScaling={false} style={[styles.listTicks, read && { color: TICK_READ }]}>{read ? '✓✓' : '✓'}</Text>}
                    <Text allowFontScaling={false} numberOfLines={1} style={[styles.last, unread && styles.lastUnread, typing && styles.typing]}>{typing ? 'typing…' : text}</Text>
                  </View>
                  <View style={styles.rowIcons}>
                    {muted && <Feather name="bell-off" size={14} color={MUTED} />}
                    {pinned && <MaterialCommunityIcons name="pin" size={15} color={MUTED} style={{ transform: [{ rotate: '35deg' }] }} />}
                    {unread && (muted ? <View style={[styles.unread, styles.unreadMuted]}><Text allowFontScaling={false} style={styles.unreadText}>{c.unread > 99 ? '99+' : c.unread}</Text></View>
                      : <LinearGradient colors={[PINK, '#C13BFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.unread}><Text allowFontScaling={false} style={styles.unreadText}>{c.unread > 99 ? '99+' : c.unread}</Text></LinearGradient>)}
                  </View>
                </View>
              </View>
            </Pressable>
          </SwipeRow>;
        }}
      />
      <Pressable style={styles.fabWrap} onPress={() => setAdding((v) => !v)} accessibilityLabel={adding ? 'Close new chat' : 'New chat'}>
        <LinearGradient colors={[PINK, '#C13BFF', PURPLE]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fab}><Feather name={adding ? 'x' : 'message-square'} size={24} color="#fff" /></LinearGradient>
      </Pressable>
    </View>}
    <AddContact visible={newContact} onClose={() => setNewContact(false)} onSave={saveContact} />
    <Prompt visible={askPhone} title="Your phone number" placeholder="e.g. 0772 123456" keyboardType="phone-pad" onClose={() => setAskPhone(false)} onSubmit={(t) => void addPhone(t)} />
    <Sheet visible={!!rowMenu} title={rowMenu ? prefs.names[rowMenu.other_id] || rowMenu.name : ''} options={rowMenu ? rowOptions(rowMenu) : []} onClose={() => setRowMenu(null)} />
  </SafeAreaView>;
}

/* ---------- swipe a chat: right to pin, left to mute or archive ---------- */
type SwipeAction = { label: string; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; color: string; onPress: () => void };
const ACTION_W = 76;
function SwipeRow({ left, right, openRef, children }: { left: SwipeAction; right: SwipeAction[]; openRef: React.MutableRefObject<(() => void) | null>; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const at = useRef(0);
  const maxRight = ACTION_W * right.length;
  const snap = (to: number) => {
    at.current = to;
    Animated.spring(x, { toValue: to, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
    if (to !== 0) { if (openRef.current && openRef.current !== close) openRef.current(); openRef.current = close; }
    else if (openRef.current === close) openRef.current = null;
  };
  const close = () => snap(0);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => { const v = Math.max(-maxRight - 20, Math.min(ACTION_W + 20, at.current + g.dx)); x.setValue(v); },
    onPanResponderRelease: (_, g) => {
      const v = at.current + g.dx;
      if (v > ACTION_W * 0.6) snap(ACTION_W); else if (v < -maxRight * 0.45) snap(-maxRight); else snap(0);
    },
    onPanResponderTerminate: () => snap(0),
  })).current;
  const run = (a: SwipeAction) => { snap(0); a.onPress(); };
  return <View style={{ overflow: 'hidden' }}>
    <View style={StyleSheet.absoluteFill}>
      <Pressable onPress={() => run(left)} style={[styles.swipeAction, { left: 0, width: ACTION_W, backgroundColor: left.color }]}><MaterialCommunityIcons name={left.icon} size={22} color="#fff" /><Text allowFontScaling={false} style={styles.swipeLabel}>{left.label}</Text></Pressable>
      {right.map((a, i) => <Pressable key={a.label} onPress={() => run(a)} style={[styles.swipeAction, { right: ACTION_W * (right.length - 1 - i), width: ACTION_W, backgroundColor: a.color }]}><MaterialCommunityIcons name={a.icon} size={22} color="#fff" /><Text allowFontScaling={false} style={styles.swipeLabel}>{a.label}</Text></Pressable>)}
    </View>
    <Animated.View style={{ transform: [{ translateX: x }], backgroundColor: '#000' }} {...pan.panHandlers}>{children}</Animated.View>
  </View>;
}

/* ================= One conversation ================= */
function Thread({ cid, me, convo, onBack }: { cid: string; me: string; convo?: Conversation; onBack: () => void }) {
  const prefs = useChatPrefs(me);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState<Message | null>(null);
  const [menu, setMenu] = useState<Message | null>(null);
  const [chatMenu, setChatMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [attach, setAttach] = useState(false);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [note, setNote] = useState('');
  const [other, setOther] = useState<Conversation | undefined>(convo);
  const list = useRef<FlatList<Message | { day: string; id: string }>>(null);
  const typingSent = useRef(0);
  const otherId = other?.other_id ?? '';
  const name = (otherId && prefs.names[otherId]) || other?.name || 'Chat';
  const blocked = prefs.blocked.includes(otherId);

  useEffect(() => { if (convo) setOther((o) => ({ ...(o ?? convo), ...convo })); }, [convo]);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; }); return () => s.remove(); }, [onBack]);

  const refreshOther = useCallback(async () => {
    if (!supabase) return;
    const { data: members } = await supabase.from('conversation_members').select('user_id,last_read_at,typing_at').eq('conversation_id', cid);
    const o = (members ?? []).find((m) => m.user_id !== me);
    if (!o) return;
    const { data: p } = await supabase.from('profiles').select('username,display_name,chat_display_name,chat_avatar_url,avatar_url,chat_last_seen_at,chat_online_until').eq('id', o.user_id).maybeSingle();
    const avatar = p ? await avatarUrl(supabase, p.chat_avatar_url || p.avatar_url).catch(() => null) : null;
    setOther((old) => ({ ...(old ?? { id: cid, last_message: '', last_at: '', unread: 0 } as Conversation), other_id: o.user_id, otherReadAt: o.last_read_at, otherTypingAt: o.typing_at, name: p?.chat_display_name || p?.display_name || p?.username || old?.name || 'Streamy friend', username: p?.username ?? '', avatar: avatar ?? old?.avatar ?? null, onlineUntil: p?.chat_online_until ?? null, lastSeenAt: p?.chat_last_seen_at ?? null }));
  }, [cid, me]);

  // Outbox: every message shows on screen the moment you tap send, online or offline.
  // Photos, voice notes and files wait on the phone and go out when internet comes back.
  const outKey = `outbox:${cid}`;
  const flushing = useRef(false);
  const serverRows = useRef<Message[]>([]);
  const show = useCallback(async (rows?: Message[]) => {
    if (rows) serverRows.current = rows;
    const queued = (await readCache<Message[]>(outKey)) ?? [];
    setMessages([...serverRows.current, ...queued]);
  }, [outKey]);

  const flush = useCallback(async () => {
    if (!supabase || flushing.current) return;
    flushing.current = true;
    const client = supabase;
    try {
      for (;;) {
        const queue = (await readCache<Message[]>(outKey)) ?? [];
        const next = queue.find((m) => !m.failed);
        if (!next) break;
        try {
          const row: Record<string, unknown> = { conversation_id: cid, sender_id: me, text: next.text ?? '' };
          if (next.kind === 'photo' || next.kind === 'voice' || next.kind === 'file') {
            const name = next.kind === 'voice' ? 'voice.m4a' : next.kind === 'photo' ? (next.file_name || 'photo.jpg') : (next.file_name || 'file');
            const path = await uploadChatFile(cid, me, next.localUri!, name, next.mime || 'application/octet-stream');
            if (next.localUri) signedCache.set(path, next.localUri); // no second download for your own media
            if (next.kind === 'photo') row.image_url = path;
            if (next.kind === 'voice') row.audio_url = path;
            if (next.kind === 'file') { row.file_url = path; row.file_name = next.file_name; }
          }
          const { error } = await client.from('messages').insert(row);
          if (error) throw error;
          const left = ((await readCache<Message[]>(outKey)) ?? []).filter((m) => m.id !== next.id);
          await writeCache(outKey, left);
        } catch (e) {
          if (isOffline(e)) { setNote('You’re offline. Messages will send when you’re back online.'); break; }
          const all = (await readCache<Message[]>(outKey)) ?? [];
          await writeCache(outKey, all.map((m) => (m.id === next.id ? { ...m, failed: true } : m)));
        }
        await show();
      }
    } finally { flushing.current = false; }
  }, [cid, me, outKey, show]);

  const load = useCallback(async () => {
    if (!supabase) return;
    const client = supabase;
    const key = `messages2:${cid}`;
    const saved = await readCache<Message[]>(key);
    if (saved && !serverRows.current.length) await show(saved);
    await flush();
    const { data, error } = await client.from('messages').select('*').eq('conversation_id', cid).order('created_at', { ascending: false }).limit(300);
    if (error) { if (isOffline(error)) setNote('You’re offline. Messages will send when you’re back online.'); return; }
    setNote('');
    const rows = ((data ?? []) as Message[]).reverse();
    writeCache(key, rows.slice(-200));
    await show(rows);
    void client.rpc('mark_read', { _cid: cid });
  }, [cid, show, flush]);

  /** Put a message on screen now, then try to send it. */
  const enqueue = async (m: Omit<Message, 'id' | 'sender_id' | 'created_at' | 'pending'>) => {
    let localUri = m.localUri;
    if (localUri && FileSystem.documentDirectory) {
      // Keep our own copy so the photo/voice note survives until it's sent.
      const dir = `${FileSystem.documentDirectory}outbox/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
      const ext = (/\.[a-z0-9]{1,5}$/i.exec(m.file_name || localUri)?.[0]) || (m.kind === 'voice' ? '.m4a' : m.kind === 'photo' ? '.jpg' : '');
      const copy = `${dir}${Date.now()}${ext}`;
      try { await FileSystem.copyAsync({ from: localUri, to: copy }); localUri = copy; } catch { /* use the original */ }
    }
    const msg: Message = { ...m, localUri, id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, sender_id: me, created_at: new Date().toISOString(), pending: true,
      image_url: m.kind === 'photo' ? localUri : null, audio_url: m.kind === 'voice' ? localUri : null, file_url: m.kind === 'file' ? localUri : null };
    const queue = (await readCache<Message[]>(outKey)) ?? [];
    await writeCache(outKey, [...queue, msg]);
    await show();
    void flush().then(() => load()).catch(() => undefined);
  };
  const retry = async (m: Message) => {
    const all = (await readCache<Message[]>(outKey)) ?? [];
    await writeCache(outKey, all.map((x) => (x.id === m.id ? { ...x, failed: false } : x)));
    await show(); void flush().then(() => load());
  };
  const discard = async (m: Message) => {
    await writeCache(outKey, ((await readCache<Message[]>(outKey)) ?? []).filter((x) => x.id !== m.id));
    await show();
  };

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    void load(); void refreshOther();
    const ch = client.channel(`thread-${cid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${cid}` }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${cid}` }, () => void refreshOther())
      .subscribe();
    const tick = setInterval(() => { void refreshOther(); void readCache<Message[]>(outKey).then((q) => { if (q?.some((m) => !m.failed)) void load(); }); }, 10_000);
    return () => { clearInterval(tick); void client.removeChannel(ch); void client.rpc('set_typing', { _cid: cid, _on: false }); };
  }, [cid, load, refreshOther, outKey]);

  const onType = (t: string) => {
    setDraft(t);
    if (!supabase || Date.now() - typingSent.current < 3000) return;
    typingSent.current = Date.now();
    void supabase.rpc('set_typing', { _cid: cid, _on: t.length > 0 });
  };

  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    const text = reply ? `↪ ${(preview(reply) || 'Attachment').slice(0, 80)}\n${body}` : body;
    setDraft(''); setReply(null); typingSent.current = 0;
    void supabase?.rpc('set_typing', { _cid: cid, _on: false });
    await enqueue({ kind: 'text', text });
  };

  const sendPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const r = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    const caption = draft.trim(); setDraft('');
    await enqueue({ kind: 'photo', text: caption, localUri: a.uri, mime: a.mimeType || 'image/jpeg', file_name: (a.fileName || 'photo.jpg').replace(/[^\w.-]+/g, '_').slice(-60) });
  };

  const sendAttachment = async (kind: 'voice' | 'file' | 'location') => {
    try {
      if (kind === 'location') {
        setSending(true);
        const text = await currentLocationText();
        if (!text) { setNote('Allow location to share where you are.'); return; }
        await enqueue({ kind: 'text', text });
        return;
      }
      if (kind === 'file') {
        const f = await pickDocument();
        if (!f) return;
        await enqueue({ kind: 'file', text: '', localUri: f.uri, mime: f.mime, file_name: f.name });
      }
    } catch (e) {
      setNote(e instanceof Error && e.message === 'too-big' ? 'Files can be up to 50 MB.' : 'Couldn’t get that. Try again.');
    } finally { setSending(false); }
  };
  const sendVoice = async (uri: string) => {
    setRecording(false);
    await enqueue({ kind: 'voice', text: '', localUri: uri, mime: 'audio/mp4' });
  };

  const cleared = prefs.cleared[cid];
  const shown = messages.filter((m) => !prefs.hidden.includes(m.id) && (!cleared || m.created_at > cleared));
  const rows = useMemo(() => {
    const out: Array<Message | { day: string; id: string }> = [];
    let last = '';
    for (const m of shown) { const d = new Date(m.created_at).toDateString(); if (d !== last) { out.push({ day: dayLabel(m.created_at), id: `day-${d}` }); last = d; } out.push(m); }
    return out;
  }, [shown]);

  const status = presenceLine(other);
  const msgOptions = (m: Message): SheetOption[] => m.pending ? [
    ...(m.failed ? [{ label: 'Try again', icon: 'refresh-cw' as const, onPress: () => void retry(m) }] : []),
    { label: m.failed ? 'Delete' : 'Cancel sending', icon: 'x-circle', danger: true, onPress: () => void discard(m) },
  ] : [
    { label: 'Reply', icon: 'corner-up-left', onPress: () => setReply(m) },
    ...(preview(m) ? [{ label: 'Copy', icon: 'copy' as const, onPress: () => { void Clipboard.setStringAsync((m.text ?? '').replace(/^↪ [^\n]*\n/, '')); setNote('Copied'); setTimeout(() => setNote(''), 1200); } }] : []),
    { label: 'Share', icon: 'share-2', onPress: () => void Share.share({ message: preview(m) || 'Streamy message' }) },
    { label: 'Delete for me', icon: 'trash-2', danger: true, onPress: () => updatePrefs(me, (p) => ({ ...p, hidden: [...p.hidden, m.id].slice(-2000) })) },
  ];
  const chatOptions: SheetOption[] = [
    { label: 'View contact', icon: 'user', onPress: () => otherId && router.push({ pathname: '/profile/[id]', params: { id: otherId } }) },
    { label: 'Edit contact name', icon: 'edit-2', onPress: () => setRenaming(true) },
    { label: prefs.muted.includes(otherId) ? 'Unmute notifications' : 'Mute notifications', icon: 'bell-off', onPress: () => updatePrefs(me, (p) => ({ ...p, muted: toggle(p.muted, otherId) })) },
    { label: 'Clear chat on this phone', icon: 'trash', onPress: () => Alert.alert('Clear this chat?', 'Messages are removed from this phone only.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => updatePrefs(me, (p) => ({ ...p, cleared: { ...p.cleared, [cid]: new Date().toISOString() } })) }]) },
    { label: blocked ? `Unblock ${name}` : `Block ${name}`, icon: 'slash', danger: !blocked, onPress: () => blocked ? updatePrefs(me, (p) => ({ ...p, blocked: toggle(p.blocked, otherId) })) : Alert.alert(`Block ${name}?`, 'You won’t see their messages or get alerts from them.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Block', style: 'destructive', onPress: () => updatePrefs(me, (p) => ({ ...p, blocked: toggle(p.blocked, otherId) })) }]) },
  ];

  return <SafeAreaView style={styles.thread} edges={['top', 'bottom']}>
    <View style={styles.threadHeader}>
      <Pressable onPress={onBack} hitSlop={10}><Feather name="arrow-left" size={24} color={FG} /></Pressable>
      <Pressable style={styles.threadWho} onPress={() => otherId && router.push({ pathname: '/profile/[id]', params: { id: otherId } })}>
        <Avatar uri={other?.avatar ?? null} name={name} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}><Text allowFontScaling={false} numberOfLines={1} style={styles.threadName}>{name}</Text>{!!status && <Text allowFontScaling={false} numberOfLines={1} style={[styles.threadStatus, status === 'online' && { color: ONLINE }, status === 'typing…' && { color: PINK, fontWeight: '700' }]}>{status}</Text>}</View>
      </Pressable>
      <Pressable hitSlop={8} onPress={() => setNote('Calls are coming soon.')} style={styles.iconButton}><Feather name="video" size={21} color={FG} /></Pressable>
      <Pressable hitSlop={8} onPress={() => setNote('Calls are coming soon.')} style={styles.iconButton}><Feather name="phone" size={20} color={FG} /></Pressable>
      <Pressable hitSlop={8} onPress={() => setChatMenu(true)} style={styles.iconButton}><Feather name="more-vertical" size={21} color={FG} /></Pressable>
    </View>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        ref={list}
        style={styles.wall}
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.messageList}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        ListFooterComponent={isTyping(other) ? <TypingBubble /> : null}
        ListEmptyComponent={<View style={styles.encrypt}><Feather name="lock" size={12} color="#E8C66A" /><Text allowFontScaling={false} style={styles.encryptText}>Say hi to {name} 👋</Text></View>}
        renderItem={({ item }) => 'day' in item ? <View style={styles.dayPill}><Text allowFontScaling={false} style={styles.dayText}>{item.day}</Text></View>
          : <Bubble m={item} mine={item.sender_id === me} read={!!other?.otherReadAt && other.otherReadAt >= item.created_at} onLongPress={() => setMenu(item)} onRetry={() => void retry(item)} />}
      />
      {!!note && <Text allowFontScaling={false} style={styles.threadNote}>{note}</Text>}
      {blocked ? <Pressable style={styles.blocked} onPress={() => updatePrefs(me, (p) => ({ ...p, blocked: toggle(p.blocked, otherId) }))}><Text allowFontScaling={false} style={styles.blockedText}>You blocked {name}. Tap to unblock.</Text></Pressable> : <>
        {reply && <View style={styles.replyBar}><View style={styles.replyLine} /><View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.replyWho}>{reply.sender_id === me ? 'You' : name}</Text><Text allowFontScaling={false} numberOfLines={1} style={styles.replyText}>{preview(reply) || 'Attachment'}</Text></View><Pressable onPress={() => setReply(null)} hitSlop={10}><Feather name="x" size={18} color={MUTED} /></Pressable></View>}
        {recording ? <View style={styles.composer}><VoiceRecorder onDone={(uri) => void sendVoice(uri)} onCancel={() => setRecording(false)} /></View> : <View style={styles.composer}>
          <View style={styles.inputWrap}>
            <Pressable hitSlop={8} onPress={() => setEmojiOpen((v) => !v)} accessibilityLabel="Emoji"><Feather name={emojiOpen ? 'type' : 'smile'} size={21} color={MUTED} /></Pressable>
            <TextInput allowFontScaling={false} value={draft} onChangeText={onType} onFocus={() => setEmojiOpen(false)} placeholder="Message" placeholderTextColor={MUTED} multiline style={styles.input} />
            <Pressable hitSlop={8} onPress={() => setAttach(true)}>{sending ? <ActivityIndicator size="small" color={PINK} /> : <Feather name="paperclip" size={20} color={MUTED} />}</Pressable>
            {!draft && <Pressable hitSlop={8} onPress={() => void sendPhoto(true)}><Feather name="camera" size={20} color={MUTED} /></Pressable>}
          </View>
          {draft.trim() ? <Pressable style={styles.sendButton} onPress={() => void send()} accessibilityLabel="Send"><Feather name="send" size={20} color="#fff" /></Pressable>
            : <Pressable style={styles.sendButton} onPress={() => { setEmojiOpen(false); setRecording(true); }} accessibilityLabel="Record voice note"><Feather name="mic" size={21} color="#fff" /></Pressable>}
        </View>}
        {emojiOpen && !recording && <EmojiPanel onPick={(e) => onType(draft + e)} />}
      </>}
    </KeyboardAvoidingView>
    <Sheet visible={!!menu} options={menu ? msgOptions(menu) : []} onClose={() => setMenu(null)} />
    <Sheet visible={chatMenu} title={name} options={chatOptions} onClose={() => setChatMenu(false)} />
    <Prompt visible={renaming} title="Contact name" initial={prefs.names[otherId] ?? ''} placeholder={other?.name} onClose={() => setRenaming(false)} onSubmit={(t) => updatePrefs(me, (p) => { const names = { ...p.names }; if (t) names[otherId] = t; else delete names[otherId]; return { ...p, names }; })} />
    <Sheet visible={attach} title="Send" options={[{ label: 'Camera', icon: 'camera', onPress: () => void sendPhoto(true) }, { label: 'Photo from gallery', icon: 'image', onPress: () => void sendPhoto(false) }, { label: 'Document', icon: 'file-text', onPress: () => void sendAttachment('file') }, { label: 'Location', icon: 'map-pin', onPress: () => void sendAttachment('location') }, { label: 'Voice note', icon: 'mic', onPress: () => setRecording(true) }]} onClose={() => setAttach(false)} />
  </SafeAreaView>;
}

function TypingBubble() {
  const dots = [useRef(new Animated.Value(0.3)).current, useRef(new Animated.Value(0.3)).current, useRef(new Animated.Value(0.3)).current];
  useEffect(() => {
    const loops = dots.map((d, i) => Animated.loop(Animated.sequence([Animated.delay(i * 160), Animated.timing(d, { toValue: 1, duration: 320, useNativeDriver: true }), Animated.timing(d, { toValue: 0.3, duration: 320, useNativeDriver: true }), Animated.delay((2 - i) * 160)])));
    loops.forEach((l) => l.start()); return () => loops.forEach((l) => l.stop());
  }, []);
  return <View style={[styles.bubble, styles.theirs, styles.typingBubble]} accessibilityLabel="typing">
    {dots.map((d, i) => <Animated.View key={i} style={[styles.typingDot, { opacity: d, transform: [{ translateY: d.interpolate({ inputRange: [0.3, 1], outputRange: [0, -3] }) }] }]} />)}
  </View>;
}

function Bubble({ m, mine, read, onLongPress, onRetry }: { m: Message; mine: boolean; read: boolean; onLongPress: () => void; onRetry?: () => void }) {
  const img = useSigned(m.image_url);
  const file = useSigned(m.file_url, false);
  const audio = useSigned(m.audio_url);
  const raw = m.text ?? '';
  const quoted = /^↪ ([^\n]*)\n/.exec(raw);
  const body = quoted ? raw.slice(quoted[0].length) : raw;
  const isStatusReply = quoted?.[1].startsWith('Status: ');
  const place = parseLocation(body);
  const [viewing, setViewing] = useState(false);
  return <Pressable onLongPress={onLongPress} delayLongPress={280} style={[styles.bubble, mine ? styles.mine : styles.theirs, !!m.image_url && { padding: 4 }]}>
    {quoted && <View style={styles.quote}><Text allowFontScaling={false} style={styles.quoteWho}>{isStatusReply ? 'Status' : 'Reply'}</Text><Text allowFontScaling={false} numberOfLines={2} style={styles.quoteText}>{isStatusReply ? quoted[1].slice(8) : quoted[1]}</Text></View>}
    {!!m.image_url && (img ? <Pressable onPress={() => setViewing(true)} onLongPress={onLongPress}><Image source={{ uri: img }} style={styles.photo} /></Pressable> : <View style={[styles.photo, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={MUTED} /></View>)}
    {!!m.audio_url && <VoicePlayer uri={audio} mine={mine} />}
    {!!m.file_url && <Pressable style={styles.attachment} onPress={() => file && void openFileNatively(file, m.file_name)}><Feather name="file" size={16} color={FG} /><Text allowFontScaling={false} numberOfLines={1} style={styles.message}>{m.file_name || 'File'}</Text></Pressable>}
    {!!m.video_share_id && <Pressable style={styles.attachment} onPress={() => m.video_share_id && router.push({ pathname: '/video/[id]', params: { id: m.video_share_id } })} onLongPress={onLongPress}><Feather name="film" size={16} color={PINK} /><Text allowFontScaling={false} style={styles.message}>Streamy video</Text></Pressable>}
    {place && <LocationCard lat={place.lat} lng={place.lng} onLongPress={onLongPress} />}
    {viewing && <PhotoViewer uri={img} onClose={() => setViewing(false)} />}
    <View style={[styles.bubbleFoot, !!m.image_url && !body && styles.photoFoot]}>
      {!!body && !place && <Text allowFontScaling={false} style={[styles.message, { flexShrink: 1 }]}>{body}</Text>}
      <View style={styles.meta}>
        <Text allowFontScaling={false} style={styles.metaTime}>{hhmm(new Date(m.created_at).getTime())}</Text>
        {mine && (m.failed ? <Feather name="alert-circle" size={12} color="#FF6B6B" /> : m.pending ? <Feather name="clock" size={11} color="rgba(255,255,255,0.7)" /> : <Text allowFontScaling={false} style={[styles.ticks, read && { color: TICK_READ }]}>{read ? '✓✓' : '✓'}</Text>)}
      </View>
    </View>
    {m.failed && <Pressable onPress={onRetry} hitSlop={6}><Text allowFontScaling={false} style={styles.failed}>Not sent · Tap to try again</Text></Pressable>}
  </Pressable>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  glow: { position: 'absolute', left: 0, right: 0, top: 0, height: 220 },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  sideSwitch: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  sideLabel: { fontFamily: 'display', color: MUTED, fontSize: 13, fontWeight: '700' },
  selectedSide: { fontFamily: 'display', color: FG, fontSize: 13, fontWeight: '800', paddingVertical: 5, borderBottomWidth: 2, borderBottomColor: PINK },
  switchDivider: { width: 1, height: 16, backgroundColor: 'rgba(255,255,255,0.14)' },
  headerActions: { flexDirection: 'row', gap: 2 },
  iconButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30, gap: 8 },
  emptyList: { alignItems: 'center', padding: 40, gap: 6 },
  emptyTitle: { fontFamily: 'display', color: FG, fontWeight: '800', fontSize: 17, textAlign: 'center' },
  subtitle: { color: MUTED, fontSize: 13, textAlign: 'center' },
  cta: { marginTop: 12, backgroundColor: PINK, borderRadius: 12, paddingHorizontal: 30, paddingVertical: 12 },
  ctaText: { color: '#fff', fontWeight: '800' },
  searchWrap: { height: 42, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1A1B1E', borderRadius: 22, marginHorizontal: 14, marginTop: 4, paddingHorizontal: 14 },
  searchInput: { flex: 1, color: FG, paddingVertical: 8, fontSize: 14 },
  filterRow: { gap: 8, paddingHorizontal: 14, paddingBottom: 8 },
  filterChip: { height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 13, justifyContent: 'center' },
  filterChipActive: { backgroundColor: 'rgba(251,44,95,0.16)', borderColor: 'rgba(251,44,95,0.45)' },
  filterLabel: { color: MUTED, fontSize: 13, fontWeight: '600' },
  filterLabelActive: { color: PINK },
  contactCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 14, marginVertical: 5, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.045)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  contactIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(251,44,95,0.14)', alignItems: 'center', justifyContent: 'center' },
  contactIconFilled: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  contactTitle: { color: FG, fontSize: 15, fontWeight: '700' },
  contactHint: { color: MUTED, fontSize: 12.5, marginTop: 2 },
  sectionLabel: { color: MUTED, fontSize: 12, fontWeight: '800', letterSpacing: 1, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
  sayHi: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: PINK },
  sayHiText: { color: PINK, fontWeight: '800', fontSize: 13 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  inviteText: { color: PINK, fontWeight: '700', fontSize: 14 },
  newChat: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  newInput: { flex: 1, color: FG, backgroundColor: '#1A1B1E', borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10 },
  goButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  note: { color: MUTED, fontSize: 12, textAlign: 'center', paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 11, paddingVertical: 7, backgroundColor: '#000' },
  rowPinned: { backgroundColor: '#0D0A14' },
  nameUnread: { fontWeight: '800', color: '#FFFFFF' },
  timeUnread: { color: PINK, fontWeight: '700' },
  lastWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3, minWidth: 0 },
  lastUnread: { color: '#D9D9DE' },
  typing: { color: PINK, fontWeight: '700' },
  listTicks: { color: MUTED, fontSize: 12, fontWeight: '800', letterSpacing: -2, marginRight: 2 },
  swipeAction: { position: 'absolute', top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 3 },
  swipeLabel: { color: '#fff', fontSize: 11, fontWeight: '700' },
  typingBubble: { flexDirection: 'row', gap: 5, paddingHorizontal: 14, paddingVertical: 12, marginTop: 4 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#C9C9CF' },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowIcons: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flex: 1, color: FG, fontWeight: '700', fontSize: 16 },
  last: { flex: 1, color: MUTED, fontSize: 14 },
  time: { color: MUTED, fontSize: 12 },
  unread: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  unreadMuted: { backgroundColor: '#4A4B52' },
  unreadText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  onlineDot: { position: 'absolute', right: 0, bottom: 0, backgroundColor: ONLINE, borderWidth: 2, borderColor: '#000' },
  fabWrap: { position: 'absolute', right: 18, bottom: 18, borderRadius: 18, elevation: 8, shadowColor: PINK, shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  fab: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  thread: { flex: 1, backgroundColor: '#0B0B0D' },
  threadHeader: { height: 58, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, backgroundColor: '#1C282E', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#26272B' },
  threadWho: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0, marginLeft: 4 },
  threadName: { color: FG, fontWeight: '800', fontSize: 16 },
  threadStatus: { color: MUTED, fontSize: 12, marginTop: 1 },
  wall: { flex: 1, backgroundColor: '#091115' },
  messageList: { paddingHorizontal: 10, paddingVertical: 12, gap: 4 },
  dayPill: { alignSelf: 'center', backgroundColor: '#1C1D21', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, marginVertical: 8 },
  dayText: { color: MUTED, fontSize: 12, fontWeight: '600' },
  encrypt: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#1C1A12', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, marginTop: 20 },
  encryptText: { color: '#F7BE2B', fontSize: 12 },
  bubble: { maxWidth: '82%', borderRadius: 12, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 5, marginVertical: 1 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#045B48', borderTopRightRadius: 3 },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#1C282E', borderTopLeftRadius: 3 },
  message: { color: FG, fontSize: 15, lineHeight: 20 },
  bubbleFoot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 8 },
  photoFoot: { position: 'absolute', right: 10, bottom: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: 'auto' },
  metaTime: { color: 'rgba(255,255,255,0.6)', fontSize: 11 },
  ticks: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '800', letterSpacing: -2 },
  quote: { backgroundColor: 'rgba(0,0,0,0.22)', borderLeftWidth: 3, borderLeftColor: PINK, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 5 },
  quoteWho: { color: PINK, fontSize: 12, fontWeight: '800' },
  quoteText: { color: 'rgba(255,255,255,0.75)', fontSize: 13 },
  photo: { width: 230, height: 270, borderRadius: 9, backgroundColor: '#26272B' },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  failed: { color: '#FF8A8A', fontSize: 11, fontWeight: '700', marginTop: 3, textAlign: 'right' },
  threadNote: { color: MUTED, fontSize: 12, textAlign: 'center', paddingVertical: 4 },
  blocked: { padding: 16, alignItems: 'center', backgroundColor: '#1C282E' },
  blockedText: { color: MUTED, fontSize: 14 },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 8, marginBottom: -2, padding: 10, backgroundColor: '#1A1B1E', borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  replyLine: { width: 3, alignSelf: 'stretch', backgroundColor: PINK, borderRadius: 2 },
  replyWho: { color: PINK, fontSize: 12, fontWeight: '800' },
  replyText: { color: MUTED, fontSize: 13 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 8, paddingVertical: 8 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#1A1B1E', borderRadius: 24, paddingLeft: 16, paddingRight: 14, minHeight: 48 },
  input: { flex: 1, color: FG, fontSize: 15, maxHeight: 120, paddingVertical: 10 },
  sendButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
});
