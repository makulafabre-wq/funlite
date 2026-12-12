import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

const pink = '#fe2c55';
type Conversation = { id: string; last_message: string; last_at: string; other_id: string; username: string; display_name: string | null };
type Message = { id: string; sender_id: string; text: string; created_at: string; image_url?: string | null; file_url?: string | null; video_share_id?: string | null; video_row_id?: string | null };

export default function ChatScreen() {
  const { conversation: requested, user: requestedUser } = useLocalSearchParams<{ conversation?: string; user?: string }>();
  const [userId, setUserId] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string | null>(requested ?? null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [profiles, setProfiles] = useState<Record<string, { username: string; display_name: string | null }>>({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data: session } = await supabase?.auth.getSession() ?? { data: { session: null } };
      const me = session.session?.user.id;
      if (!me) { if (alive) { setBusy(false); setError('Sign in to use Funtok chat.'); } return; }
      setUserId(me);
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
      if (alive) { setProfiles(peopleById as typeof profiles); setConversations(list); if (requested && ids.includes(requested)) setSelected(requested); }
    };
    void load().catch((e) => alive && setError(e instanceof Error ? e.message : 'Could not load conversations.')).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [requested]);

  useEffect(() => {
    if (!selected || !supabase) return;
    const client = supabase;
    let alive = true;
    const load = async () => {
      const { data } = await client.from('messages').select('id,sender_id,text,created_at').eq('conversation_id', selected).order('created_at', { ascending: true }).limit(300);
      if (alive) setMessages((data ?? []) as Message[]);
    };
    void load();
    const channel = client.channel(`native-chat-${selected}`).on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${selected}` }, load).subscribe();
    void client.rpc('mark_read', { _cid: selected });
    return () => { alive = false; void client.removeChannel(channel); };
  }, [selected]);

  const send = async () => {
    const text = draft.trim();
    if (!text || !selected || !supabase) return;
    setDraft('');
    const { error: sendError } = await supabase.from('messages').insert({ conversation_id: selected, sender_id: userId, text });
    if (sendError) { setDraft(text); setError(sendError.message); }
  };

  const startChat = async () => {
    if (!supabase) return;
    const username = draft.trim().replace(/^@/, '');
    if (!username) { setError('Enter a Funtok username in the box first.'); return; }
    const { data: person } = await supabase.from('profiles').select('id').eq('username', username).maybeSingle();
    if (!person) { setError('No user found with that username.'); return; }
    const { data: id, error: startError } = await supabase.rpc('start_conversation', { _other: person.id });
    if (startError || !id) { setError(startError?.message ?? 'Could not start chat.'); return; }
    setDraft(''); setSelected(id as string); setError('');
  };

  const person = conversations.find((c) => c.id === selected);
  return <SafeAreaView style={styles.page} edges={['top','bottom']}>
    <View style={styles.header}><Pressable onPress={() => selected ? setSelected(null) : router.back()}><Text style={styles.back}>‹</Text></Pressable><View style={{ flex: 1 }}><Text style={styles.title}>{selected ? person?.display_name || person?.username || profiles[person?.other_id ?? '']?.username || 'Chat' : 'Chat Side'}</Text><Text style={styles.subtitle}>{selected ? 'Messages stay in sync with Funtok' : 'Your conversations'}</Text></View><Text style={styles.brand}>FUN</Text></View>
    {busy ? <ActivityIndicator color={pink} style={{ flex: 1 }} /> : error && !userId ? <View style={styles.empty}><Text style={styles.emptyTitle}>{error}</Text><Pressable onPress={() => router.push('/auth')}><Text style={styles.cta}>Sign in</Text></Pressable></View> : selected ? <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList data={messages} keyExtractor={(m) => m.id} contentContainerStyle={styles.messageList} renderItem={({ item }) => <View style={[styles.bubble, item.sender_id === userId ? styles.mine : styles.theirs]}><Text style={styles.message}>{item.text}</Text></View>} />
      <View style={styles.composer}><TextInput value={draft} onChangeText={setDraft} placeholder="Message..." placeholderTextColor="#888" style={styles.input} onSubmitEditing={() => void send()} /><Pressable style={styles.send} onPress={() => void send()}><Text style={{ color: '#fff', fontWeight: '800' }}>Send</Text></Pressable></View>
    </KeyboardAvoidingView> : <View style={{ flex: 1 }}>
      <View style={styles.newChat}><TextInput value={draft} onChangeText={setDraft} placeholder="Start chat · enter username" placeholderTextColor="#888" autoCapitalize="none" style={styles.input} /><Pressable style={styles.send} onPress={() => void startChat()}><Text style={{ color: '#fff', fontWeight: '800' }}>Go</Text></Pressable></View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <FlatList data={conversations} keyExtractor={(c) => c.id} ListEmptyComponent={<View style={styles.empty}><Text style={styles.emptyTitle}>No conversations yet</Text><Text style={styles.subtitle}>Start chatting with a Funtok username above.</Text></View>} renderItem={({ item }) => <Pressable style={styles.conversation} onPress={() => { setSelected(item.id); setError(''); }}><View style={styles.avatar}><Text style={styles.avatarText}>{(item.display_name || item.username).slice(0, 1).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={styles.name}>{item.display_name || item.username}</Text><Text numberOfLines={1} style={styles.last}>{item.last_message || `@${item.username}`}</Text></View><Text style={styles.time}>{item.last_at ? new Date(item.last_at).toLocaleDateString() : ''}</Text></Pressable>} />
    </View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#080808' }, header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#333' }, back: { color: '#fff', fontSize: 35, width: 25 }, title: { color: '#fff', fontWeight: '800', fontSize: 18 }, subtitle: { color: '#999', fontSize: 12, marginTop: 3 }, brand: { color: pink, fontWeight: '900' }, empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 30 }, emptyTitle: { color: '#fff', fontWeight: '800', fontSize: 18, textAlign: 'center', marginBottom: 8 }, cta: { color: pink, marginTop: 15, fontWeight: '800' }, newChat: { flexDirection: 'row', gap: 8, padding: 12 }, input: { flex: 1, color: '#fff', backgroundColor: '#202020', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 10 }, send: { backgroundColor: pink, paddingHorizontal: 16, borderRadius: 22, justifyContent: 'center' }, error: { color: '#ff9bac', paddingHorizontal: 16 }, conversation: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#222' }, avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#323232', alignItems: 'center', justifyContent: 'center' }, avatarText: { color: '#fff', fontSize: 19, fontWeight: '800' }, name: { color: '#fff', fontWeight: '700', fontSize: 15 }, last: { color: '#aaa', marginTop: 4, fontSize: 13 }, time: { color: '#888', fontSize: 11 }, messageList: { padding: 14, gap: 10 }, bubble: { maxWidth: '80%', borderRadius: 18, padding: 11 }, mine: { alignSelf: 'flex-end', backgroundColor: '#a91e3b' }, theirs: { alignSelf: 'flex-start', backgroundColor: '#292929' }, message: { color: '#fff', fontSize: 15 }, composer: { flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#333' } });
