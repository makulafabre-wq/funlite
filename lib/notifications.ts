import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { supabase } from './supabase';
import { readCache, writeCache } from './offline';
import { loadPrefs } from './chat-prefs';
import { getSessionSafe, storedSession } from './session';
import { saveIncoming } from './messageCache';

/**
 * Streamy notifications without Firebase. While the app is open or in the
 * background, it listens for new chat messages and checks for new
 * followers, likes and comments, then pops up a phone notification.
 * If Android fully closes the app, nothing arrives until it opens again.
 */

export type ActivityItem = {
  id: string;
  type: 'follow' | 'like' | 'comment';
  actorId: string;
  actorName: string;
  text: string;
  at: string;
};

let openConversation: string | null = null;
/** The chat screen tells us which conversation is open, so it doesn't pop up for it. */
export function setOpenConversation(id: string | null) { openConversation = id; }

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as { conversation?: string } | undefined;
    const inThatChat = Boolean(data?.conversation && data.conversation === openConversation && AppState.currentState === 'active');
    return { shouldShowBanner: !inThatChat, shouldShowList: !inThatChat, shouldPlaySound: !inThatChat, shouldSetBadge: false };
  },
});

let channelsReady = false;
async function prepare() {
  if (Platform.OS === 'android' && !channelsReady) {
    await Notifications.setNotificationChannelAsync('messages', { name: 'Messages', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200], lightColor: '#FB2C5F' });
    await Notifications.setNotificationChannelAsync('activity', { name: 'Followers, likes and comments', importance: Notifications.AndroidImportance.DEFAULT, lightColor: '#FB2C5F' });
    channelsReady = true;
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function show(title: string, body: string, data: Record<string, string>, channel: 'messages' | 'activity') {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data, color: '#FB2C5F' },
    trigger: Platform.OS === 'android' ? { channelId: channel } : null,
  }).catch(() => undefined);
}

const names = new Map<string, string>();
async function nameOf(ids: string[]) {
  const missing = [...new Set(ids)].filter((id) => !names.has(id));
  if (missing.length && supabase) {
    const { data } = await supabase.from('profiles').select('id,username,display_name').in('id', missing);
    for (const p of data ?? []) names.set(p.id, p.display_name || p.username || 'Someone');
  }
  return (id: string) => names.get(id) ?? 'Someone';
}

/** New followers, likes and comments on your videos since a time. */
export async function fetchActivity(me: string, since: string, limit = 50): Promise<ActivityItem[]> {
  if (!supabase) return [];
  const { data: mine } = await supabase.from('videos').select('id,caption').eq('user_id', me).limit(500);
  const videoIds = (mine ?? []).map((v) => v.id);
  const [follows, likes, comments] = await Promise.all([
    supabase.from('follows').select('follower_id,created_at').eq('following_id', me).gt('created_at', since).order('created_at', { ascending: false }).limit(limit),
    videoIds.length ? supabase.from('likes').select('user_id,video_id,created_at').in('video_id', videoIds).neq('user_id', me).gt('created_at', since).order('created_at', { ascending: false }).limit(limit) : Promise.resolve({ data: [] as Array<{ user_id: string; video_id: string; created_at: string }>, error: null }),
    videoIds.length ? supabase.from('comments').select('id,user_id,video_id,text,created_at').in('video_id', videoIds).neq('user_id', me).gt('created_at', since).order('created_at', { ascending: false }).limit(limit) : Promise.resolve({ data: [] as Array<{ id: string; user_id: string; video_id: string; text: string; created_at: string }>, error: null }),
  ]);
  if (follows.error) throw follows.error;
  const name = await nameOf([
    ...(follows.data ?? []).map((f) => f.follower_id),
    ...(likes.data ?? []).map((l) => l.user_id),
    ...(comments.data ?? []).map((c) => c.user_id),
  ]);
  const items: ActivityItem[] = [
    ...(follows.data ?? []).map((f) => ({ id: `f:${f.follower_id}:${f.created_at}`, type: 'follow' as const, actorId: f.follower_id, actorName: name(f.follower_id), text: 'started following you', at: f.created_at })),
    ...(likes.data ?? []).map((l) => ({ id: `l:${l.user_id}:${l.video_id}`, type: 'like' as const, actorId: l.user_id, actorName: name(l.user_id), text: 'gave your video a Big up', at: l.created_at })),
    ...(comments.data ?? []).map((c) => ({ id: `c:${c.id}`, type: 'comment' as const, actorId: c.user_id, actorName: name(c.user_id), text: `talked: ${c.text}`, at: c.created_at })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

/* ---------- unread count for the bell on your profile ---------- */
const listeners = new Set<(n: number) => void>();
let unread = 0;
function setUnread(n: number) { unread = n; listeners.forEach((l) => l(n)); }
export function useUnreadActivity() {
  const [n, setN] = useState(unread);
  useEffect(() => { listeners.add(setN); return () => { listeners.delete(setN); }; }, []);
  return n;
}
/** Call when the Activity screen opens: everything up to now counts as seen. */
export function markActivitySeen(me: string) {
  writeCache(`notif:seen:${me}`, new Date().toISOString());
  setUnread(0);
}

function openFromNotification(data: Record<string, unknown> | undefined) {
  if (!data) return;
  if (typeof data.conversation === 'string') router.navigate({ pathname: '/chat', params: { conversation: data.conversation } });
  else if (data.screen === 'activity') router.push('/activity');
}

/** Runs once in the app's root. Starts and stops with sign-in. */
export function NotificationWatcher() {
  const [me, setMe] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    void getSessionSafe().then(({ data }) => setMe(data.session?.user.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((e, s) => { if (s || e === 'SIGNED_OUT') setMe(s?.user.id ?? null); else void storedSession().then((saved) => setMe(saved?.user.id ?? null)); });
    return () => data.subscription.unsubscribe();
  }, []);

  // Tapping a notification opens the chat, or the Activity list.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => openFromNotification(r.notification.request.content.data));
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) { openFromNotification(r.notification.request.content.data); void Notifications.clearLastNotificationResponseAsync?.(); }
    }).catch(() => undefined);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!supabase || !me) { setUnread(0); return; }
    const client = supabase;
    let alive = true;
    let allowed = false;
    void prepare().then((ok) => { allowed = ok; }).catch(() => undefined);

    // New chat messages, the moment they arrive.
    const channel = client.channel(`notify-${me}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async (payload) => {
        const m = payload.new as { id: string; sender_id: string; conversation_id: string; text: string | null; image_url?: string | null; audio_url?: string | null; file_url?: string | null; video_share_id?: string | null };
        if (alive) void saveIncoming(client, [payload.new as never]); // keep it for offline, even before the chat is opened
        if (!alive || !allowed || m.sender_id === me) return;
        const prefs = await loadPrefs(me);
        if (prefs.muted.includes(m.sender_id) || prefs.blocked.includes(m.sender_id)) return;
        const name = (await nameOf([m.sender_id]))(m.sender_id);
        const body = m.text?.replace(/^↪ Status: [^\n]*\n/, 'Replied to your status: ').replace(/^↪ [^\n]*\n/, '').trim() || (m.image_url ? '📷 Photo' : m.audio_url ? '🎤 Voice message' : m.video_share_id ? '🎬 Shared a video' : m.file_url ? '📎 File' : 'New message');
        await show(name, body, { conversation: m.conversation_id }, 'messages');
      })
      .subscribe();

    // Followers, likes and comments: check now, every 45 seconds, and when you come back to the app.
    const check = async () => {
      const lastKey = `notif:last:${me}`;
      const last = await readCache<string>(lastKey);
      const now = new Date().toISOString();
      if (!last) { writeCache(lastKey, now); writeCache(`notif:seen:${me}`, now); return; } // first time: don't flood old activity
      const items = await fetchActivity(me, last, 20).catch(() => null);
      if (!alive || !items) return;
      writeCache(lastKey, items[0]?.at && items[0].at > now ? items[0].at : now);
      const seen = (await readCache<string>(`notif:seen:${me}`)) ?? last;
      const recent = await fetchActivity(me, seen, 50).catch(() => []);
      if (alive) setUnread(recent.length);
      if (!allowed || !items.length) return;
      if (items.length <= 3) {
        for (const item of items.reverse()) await show(item.actorName, item.text, { screen: 'activity' }, 'activity');
      } else {
        const people = [...new Set(items.map((i) => i.actorName))];
        await show('Streamy', `${people.slice(0, 2).join(', ')}${people.length > 2 ? ` and ${people.length - 2} more` : ''} — ${items.length} new followers, Big ups and talks`, { screen: 'activity' }, 'activity');
      }
    };
    // Online / last seen for Chat, like the web app.
    const presence = (online: boolean) => void client.rpc('update_chat_presence', { _online: online, _share: true }).then(() => undefined, () => undefined);
    presence(AppState.currentState === 'active');
    const beat = setInterval(() => { if (AppState.currentState === 'active') presence(true); }, 45_000);
    const presenceSub = AppState.addEventListener('change', (s) => presence(s === 'active'));
    void check();
    const timer = setInterval(() => void check(), 45_000);
    const appSub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => { alive = false; clearInterval(timer); clearInterval(beat); presenceSub.remove(); appSub.remove(); void client.removeChannel(channel); };
  }, [me]);

  return null;
}
