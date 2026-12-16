import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { BrandLogo } from '../../components/BrandLogo';
import { useSession } from '../../lib/session';
import { isOffline, readCache, writeCache } from '../../lib/offline';
import { setOpenConversation } from '../../lib/notifications';

const pink = '#FB2C5F';
type Conversation = { id: string; last_message: string; last_at: string; other_id: string; username: string; display_name: string | null };
type Message = { pending?: boolean; id: string; sender_id: string; text: string; created_at: string; image_url?: string | null; file_url?: string | null; video_share_id?: string | null; video_row_id?: string | null };

export default function ChatScreen() {
  const { conversation: requested, user: requestedUser, video: requestedVideo, videoRow: requestedVideoRow } = useLocalSearchParams<{ conversation?: string; user?: string; video?: string; videoRow?: string }>();
  const [userId, setUserId] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string | null>(requested ?? null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [profiles, setProfiles] = useState<Record<string, { username: string; display_name: string | null }>>({});
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState('All');
  const sharedVideoKeys = useRef(new Set<string>());
  const { userId: sessionUser } = useSession();
  const navigation = useNavigation();

  // An open conversation fills the screen, like WhatsApp: hide the bottom bar.
  useEffect(() => {
    navigation.setOptions({ tabBarStyle: selected ? { display: 'none' } : undefined });
  }, [navigation, selected]);

  // No pop-up for the chat you're reading.
  useEffect(() => { setOpenConversation(selected); return () => setOpenConversation(null); }, [selected]);

  // Phone back button closes the open conversation instead of leaving the app.
  useEffect(() => {
    if (!selected) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setSelected(null); return true; });
    return () => sub.remove();
  }, [selected]);

  useEffect(() => {
    let alive = true;
    setBusy(true); setError('');
    const load = async () => {
      const { data: session } = await supabase?.auth.getSession() ?? { data: { session: null } };
      const me = session.session?.user.id;
      if (!me) { if (alive) { setUserId(''); setConversations([]); setSelected(null); setBusy(false); setError('Sign in to use Funtok chat.'); } return; }
      setUserId(me);
      // Open with the chats saved on this phone, then refresh from the internet.
      const saved = await readCache<{ list: Conversation[]; people: typeof profiles }>(`chats:${me}`);
      if (saved && alive) { setConversations(saved.list); setProfiles(saved.people); setBusy(false); }
      if (requestedUser && requestedUser !== me) {
        const { data: id, error: startError } = await supabase!.rpc('start_conversation', { _other: requestedUser });
        if (!startError && id) setSelected(id as string);
      }
      const { data: memberships, error: memberError } = await supabase!.from('conversation_members').select('conversation_id,user_id,unread').eq('user_id', me);
      if (memberError) throw memberError;
      const ids = (memberships ?? []).map((m) => m.conversation_id);
      if (!ids.length) { if (alive) setConversations([]); return; }
      const [{ data: members }, { data: rawConvos }, { data: people }] = await Promise.all([
        supabase!.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids),
        supabase!.from('conversations').select('id,last_message,last_at').in('id', ids),
        supabase!.from('profiles').select('id,username,display_name'),
      ]);
      const peopleById = Object.fromEntries((people ?? []).map((p) => [p.id, p]));
      const list = (rawConvos ?? []).map((c) => {
        const other = (members ?? []).find((m) => m.conversation_id === c.id && m.user_id !== me)?.user_id ?? '';
        return { ...c, other_id: other, username: peopleById[other]?.username ?? 'Funtok friend', display_name: peopleById[other]?.display_name ?? null };
      }).sort((a, b) => (b.last_at ?? '').localeCompare(a.last_at ?? '')) as Conversation[];
      const keptPeople = Object.fromEntries(list.map((c) => [c.other_id, peopleById[c.other_id]]).filter(([, p]) => p)) as typeof profiles;
      writeCache(`chats:${me}`, { list, people: keptPeople });
      if (alive) { setProfiles(peopleById as typeof profiles); setConversations(list); if (requested && ids.includes(requested)) setSelected(requested); }
    };
    void load().catch((e) => alive && setError(isOffline(e) ? 'You’re offline. Showing saved chats.' : 'Couldn’t refresh chats.')).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [requested, sessionUser]);

  useEffect(() => {
    if (!selected || !supabase) return;
    const client = supabase;
    let alive = true;
    const key = `messages:${selected}`;
    const outboxKey = `outbox:${selected}`;
    const load = async () => {
      const [saved, outbox] = await Promise.all([readCache<Message[]>(key), readCache<Message[]>(outboxKey)]);
      const queued = outbox ?? [];
      if (saved && alive) setMessages([...saved, ...queued]);
      // Send anything typed while offline, in order.
      const stillQueued: Message[] = [];
      for (const item of queued) {
        const { error } = await client.from('messages').insert({ conversation_id: selected, sender_id: item.sender_id, text: item.text });
        if (error) stillQueued.push(item);
      }
      writeCache(outboxKey, stillQueued);
      const { data, error } = await client.from('messages').select('id,sender_id,text,created_at').eq('conversation_id', selected).order('created_at', { ascending: true }).limit(300);
      if (error || !alive) return;
      const rows = (data ?? []) as Message[];
      writeCache(key, rows.slice(-200));
      setMessages([...rows, ...stillQueued]);
    };
    setMessages([]);
    void load();
    const retry = setInterval(() => { void readCache<Message[]>(outboxKey).then((q) => { if (q?.length) void load(); }); }, 10000);
    const channel = client.channel(`native-chat-${selected}`).on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${selected}` }, load).subscribe();
    void client.rpc('mark_read', { _cid: selected });
    return () => { alive = false; clearInterval(retry); void client.removeChannel(channel); };
  }, [selected]);

  useEffect(() => {
    if (!selected || !supabase || !requestedVideo || !userId) return;
    const key = `${selected}:${requestedVideo}`;
    if (sharedVideoKeys.current.has(key)) return;
    sharedVideoKeys.current.add(key);
    void supabase.from('messages').insert({
      conversation_id: selected,
      sender_id: userId,
      text: '',
      video_share_id: requestedVideo,
      video_row_id: requestedVideoRow || null,
    }).then(({ error }) => {
      if (error) sharedVideoKeys.current.delete(key);
      else setError('');
    });
  }, [selected, requestedVideo, requestedVideoRow, userId]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !selected || !supabase) return;
    setDraft('');
    const { error: sendError } = await supabase.from('messages').insert({ conversation_id: selected, sender_id: userId, text });
    if (!sendError) return;
    if (!isOffline(sendError)) { setDraft(text); setError('Message not sent. Try again.'); return; }
    // Offline: keep it with a clock and send it when the internet is back.
    const queued: Message = { id: `local-${Date.now()}`, sender_id: userId, text, created_at: new Date().toISOString(), pending: true };
    const outboxKey = `outbox:${selected}`;
    const outbox = (await readCache<Message[]>(outboxKey)) ?? [];
    writeCache(outboxKey, [...outbox, queued]);
    setMessages((old) => [...old, queued]);
  };

  const startChat = async () => {
    if (!supabase) return;
    const username = draft.trim().replace(/^@/, '');
    if (!username) { setError('Enter a Funtok username in the box first.'); return; }
    const { data: person } = await supabase.from('profiles').select('id').eq('username', username).maybeSingle();
    if (!person) { setError('No user found with that username.'); return; }
    const { data: id, error: startError } = await supabase.rpc('start_conversation', { _other: person.id });
    if (startError || !id) { setError(startError?.message ?? 'Could not start chat.'); return; }
    setDraft(''); setSelected(id as string); setAdding(false); setError('');
  };

  const person = conversations.find((c) => c.id === selected);
  const visibleConversations = conversations.filter((c) => `${c.display_name ?? ''} ${c.username}`.toLowerCase().includes(search.toLowerCase()));
  return <SafeAreaView style={styles.page} edges={selected ? ['top', 'bottom'] : ['top']}>
    <View style={styles.header}>
      {selected ? <Pressable hitSlop={10} onPress={() => setSelected(null)}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable> : <BrandLogo size="small" />}
      <View style={styles.sideSwitch}><Pressable hitSlop={8} onPress={() => router.navigate('/')}><Text allowFontScaling={false} style={styles.sideLabel}>FUN</Text></Pressable><Text allowFontScaling={false} style={styles.switchDivider} /><Text allowFontScaling={false} style={styles.selectedSide}>CHAT</Text></View>
      <View style={styles.headerActions}>
        {!selected && <Pressable onPress={() => setSearchOpen((v) => !v)} style={styles.iconButton}><MaterialCommunityIcons name="magnify" size={23} color="#fff" /></Pressable>}
        {!selected && <Pressable onPress={() => setAdding((v) => !v)} style={styles.iconButton}><MaterialCommunityIcons name="message-plus-outline" size={22} color="#fff" /></Pressable>}
      </View>
    </View>
    {busy ? <ActivityIndicator color={pink} style={{ flex: 1 }} /> : error && !userId ? <View style={styles.empty}><Text allowFontScaling={false} style={styles.emptyTitle}>{error}</Text><Pressable onPress={() => router.push('/auth')}><Text allowFontScaling={false} style={styles.cta}>Sign in</Text></Pressable></View> : selected ? <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList data={messages} keyExtractor={(m) => m.id} contentContainerStyle={styles.messageList} renderItem={({ item }) => <View style={[styles.bubble, item.sender_id === userId ? styles.mine : styles.theirs]}><Text allowFontScaling={false} style={styles.message}>{item.text}</Text>{item.pending && <MaterialCommunityIcons name="clock-outline" size={11} color="rgba(255,255,255,0.7)" style={{ alignSelf: 'flex-end', marginTop: 2 }} />}</View>} />
      <View style={styles.composer}><TextInput allowFontScaling={false} value={draft} onChangeText={setDraft} placeholder="Message..." placeholderTextColor="#97989F" style={styles.input} onSubmitEditing={() => void send()} /><Pressable style={styles.send} onPress={() => void send()}><Text allowFontScaling={false} style={{ color: '#fff', fontWeight: '800' }}>Send</Text></Pressable></View>
    </KeyboardAvoidingView> : <View style={{ flex: 1 }}>
      {searchOpen && <View style={styles.searchWrap}><MaterialCommunityIcons name="magnify" size={18} color="#97989F" /><TextInput allowFontScaling={false} value={search} onChangeText={setSearch} placeholder="Search chats..." placeholderTextColor="#97989F" style={styles.searchInput} /></View>}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statusRow}>
        <Pressable style={styles.statusItem}><View style={styles.statusRing}><Text allowFontScaling={false} style={styles.statusLetter}>{userId ? (profiles[userId]?.username ?? 'Y').slice(0, 1).toUpperCase() : '+'}</Text><Text allowFontScaling={false} style={styles.statusPlus}>+</Text></View><Text allowFontScaling={false} numberOfLines={1} style={styles.statusLabel}>My status +</Text></Pressable>
        {conversations.slice(0, 8).map((c) => <Pressable key={c.id} style={styles.statusItem} onPress={() => setSelected(c.id)}><View style={[styles.statusRing, styles.statusRingActive]}><Text allowFontScaling={false} style={styles.statusLetter}>{(c.display_name || c.username).slice(0, 1).toUpperCase()}</Text></View><Text allowFontScaling={false} numberOfLines={1} style={styles.statusLabel}>{c.display_name || c.username}</Text></Pressable>)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>{['All', 'Unread', 'Groups', 'Market'].map((value) => <Pressable key={value} onPress={() => setFilter(value)} style={[styles.filterChip, filter === value && styles.filterChipActive]}><Text allowFontScaling={false} style={[styles.filterLabel, filter === value && styles.filterLabelActive]}>{value}</Text></Pressable>)}</ScrollView>
      {adding && <View style={styles.newChat}><TextInput allowFontScaling={false} value={draft} onChangeText={setDraft} placeholder="Enter username to start a chat" placeholderTextColor="#97989F" autoCapitalize="none" style={styles.input} /><Pressable style={styles.send} onPress={() => void startChat()}><Text allowFontScaling={false} style={{ color: '#fff', fontWeight: '800' }}>Go</Text></Pressable></View>}
      {!!error && <Text allowFontScaling={false} style={styles.error}>{error}</Text>}
      <FlatList data={visibleConversations} keyExtractor={(c) => c.id} ListEmptyComponent={<View style={styles.empty}><Text allowFontScaling={false} style={styles.emptyTitle}>No conversations yet</Text><Text allowFontScaling={false} style={styles.subtitle}>Start chatting with a Funtok username above.</Text></View>} renderItem={({ item }) => <Pressable style={styles.conversation} onPress={() => { setSelected(item.id); setError(''); }}><View style={styles.avatar}><Text allowFontScaling={false} style={styles.avatarText}>{(item.display_name || item.username).slice(0, 1).toUpperCase()}</Text></View><View style={{ flex: 1 }}><View style={styles.conversationHeading}><Text allowFontScaling={false} style={styles.name}>{item.display_name || item.username}</Text><Text allowFontScaling={false} style={styles.time}>{item.last_at ? new Date(item.last_at).toLocaleDateString() : ''}</Text></View><Text allowFontScaling={false} numberOfLines={1} style={styles.last}>{item.last_message || `@${item.username}`}</Text></View></Pressable>} />
    </View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.1)' },
  back: { color: '#fff', fontSize: 35, width: 25 },
  title: { color: '#fff', fontWeight: '800', fontSize: 18 },
  subtitle: { color: '#97989F', fontSize: 12, marginTop: 3 },
  sideSwitch: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  sideLabel: { color: '#97989F', fontSize: 13, fontWeight: '700' },
  selectedSide: { color: '#fff', fontSize: 13, fontWeight: '800', paddingVertical: 5, borderBottomWidth: 2, borderBottomColor: pink },
  switchDivider: { width: 1, height: 16, backgroundColor: 'rgba(255,255,255,0.14)' },
  headerActions: { flexDirection: 'row', gap: 2 },
  iconButton: { width: 34, height: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30 },
  emptyTitle: { color: '#fff', fontWeight: '800', fontSize: 18, textAlign: 'center', marginBottom: 8 },
  cta: { color: pink, marginTop: 15, fontWeight: '800' },
  searchWrap: { height: 42, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1A1B1E', borderRadius: 22, marginHorizontal: 14, marginTop: 10, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: '#fff', paddingVertical: 8 },
  statusRow: { gap: 14, paddingHorizontal: 14, paddingVertical: 12 },
  statusItem: { width: 62, alignItems: 'center', gap: 5 },
  statusRing: { width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: '#454545', alignItems: 'center', justifyContent: 'center' },
  statusRingActive: { borderWidth: 2, borderColor: pink },
  statusLetter: { color: '#fff', fontSize: 20, fontWeight: '800' },
  statusPlus: { position: 'absolute', right: -2, bottom: -1, color: '#fff', backgroundColor: pink, width: 20, height: 20, borderRadius: 10, textAlign: 'center', lineHeight: 20, fontSize: 15, overflow: 'hidden' },
  statusLabel: { color: '#97989F', fontSize: 10, maxWidth: 60 },
  filterRow: { gap: 8, paddingHorizontal: 14, paddingBottom: 10 },
  filterChip: { height: 34, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 15, justifyContent: 'center' },
  filterChipActive: { backgroundColor: 'rgba(251,44,95,0.16)', borderColor: 'rgba(251,44,95,0.24)' },
  filterLabel: { color: '#97989F', fontSize: 12, fontWeight: '600' },
  filterLabelActive: { color: pink },
  newChat: { flexDirection: 'row', gap: 8, padding: 12 },
  input: { flex: 1, color: '#fff', backgroundColor: '#1A1B1E', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 10 },
  send: { backgroundColor: pink, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center' },
  error: { color: '#ff9bac', paddingHorizontal: 16 },
  conversation: { minHeight: 76, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 10, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#323232', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  avatarText: { color: '#fff', fontSize: 19, fontWeight: '800' },
  conversationHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  name: { color: '#fff', fontWeight: '700', fontSize: 15 },
  last: { color: '#97989F', marginTop: 4, fontSize: 13 },
  time: { color: '#97989F', fontSize: 11 },
  messageList: { padding: 14, gap: 10 },
  bubble: { maxWidth: '80%', borderRadius: 18, padding: 11 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#612b58', borderWidth: 1, borderColor: 'rgba(251,44,95,0.34)' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#1A1B1E' },
  message: { color: '#fff', fontSize: 15 },
  composer: { flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)' },
});
