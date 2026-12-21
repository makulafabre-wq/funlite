import type { SupabaseClient } from '@supabase/supabase-js';
import { readCache, writeCache } from './offline';
import { cachedStorageUrl } from './imageCache';

/**
 * Saves chat messages on the phone as soon as they arrive, before you open the chat,
 * so every chat can be read offline. Photos and voice notes are downloaded too.
 * Documents are not, so big files don't use up data until someone opens them.
 */
type Row = { id: string; conversation_id: string; created_at?: string; image_url?: string | null; audio_url?: string | null } & Record<string, unknown>;

const KEEP = 200;
const key = (cid: string) => `messages2:${cid}`;
let queue: Promise<unknown> = Promise.resolve();

/** Adds messages to their chat's saved copy (one write at a time, so nothing is lost). */
export function saveIncoming(client: SupabaseClient, rows: Row[]) {
  const run = async () => {
    const byChat = new Map<string, Row[]>();
    for (const r of rows) if (r?.id && r.conversation_id) byChat.set(r.conversation_id, [...(byChat.get(r.conversation_id) ?? []), r]);
    for (const [cid, fresh] of byChat) {
      const saved = (await readCache<Row[]>(key(cid))) ?? [];
      const all = new Map(saved.map((m) => [m.id, m]));
      for (const m of fresh) all.set(m.id, { ...all.get(m.id), ...m });
      const merged = [...all.values()].sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))).slice(-KEEP);
      writeCache(key(cid), merged);
    }
    for (const m of rows) {
      if (m.image_url) await cachedStorageUrl(client, 'chat-media', m.image_url).catch(() => null);
      if (m.audio_url) await cachedStorageUrl(client, 'chat-media', m.audio_url).catch(() => null);
    }
  };
  queue = queue.then(run, run);
  return queue;
}

/** Fetches the latest messages of all your chats and saves them, so they open offline. */
export async function prefetchChats(client: SupabaseClient, conversationIds: string[]) {
  if (!conversationIds.length) return;
  const { data, error } = await client.from('messages').select('*').in('conversation_id', conversationIds)
    .order('created_at', { ascending: false }).limit(Math.min(1000, conversationIds.length * 60));
  if (error || !data) return;
  await saveIncoming(client, data as Row[]);
}
