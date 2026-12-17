import { useEffect, useState } from 'react';
import { readCache, writeCache } from './offline';

/** Chat choices kept on this phone, like WhatsApp: pin, mute, archive, block, clear, hide. */
export type ChatPrefs = { pinned: string[]; muted: string[]; archived: string[]; blocked: string[]; cleared: Record<string, string>; hidden: string[]; names: Record<string, string> };
const EMPTY: ChatPrefs = { pinned: [], muted: [], archived: [], blocked: [], cleared: {}, hidden: [], names: {} };
const listeners = new Set<(p: ChatPrefs) => void>();
let current: { me: string; prefs: ChatPrefs } | null = null;

export async function loadPrefs(me: string): Promise<ChatPrefs> {
  if (current?.me === me) return current.prefs;
  const saved = await readCache<Partial<ChatPrefs>>(`chatprefs:${me}`);
  current = { me, prefs: { ...EMPTY, ...(saved ?? {}) } };
  return current.prefs;
}
export function updatePrefs(me: string, change: (p: ChatPrefs) => ChatPrefs) {
  const base = current?.me === me ? current.prefs : EMPTY;
  const next = change(base);
  current = { me, prefs: next };
  writeCache(`chatprefs:${me}`, next);
  listeners.forEach((l) => l(next));
}
export const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function useChatPrefs(me: string) {
  const [prefs, setPrefs] = useState<ChatPrefs>(EMPTY);
  useEffect(() => {
    if (!me) return;
    void loadPrefs(me).then(setPrefs);
    listeners.add(setPrefs);
    return () => { listeners.delete(setPrefs); };
  }, [me]);
  return prefs;
}
