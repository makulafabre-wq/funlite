import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FeedVideo } from './feed';

/**
 * Streamy keeps what you already loaded on the phone, like WhatsApp and
 * TikTok: chats, Market and profiles open from here even with no internet,
 * and fresh content replaces it when you're back online.
 */
const PREFIX = 'funtok:offline:';

export async function readCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch { return null; }
}

export function writeCache(key: string, value: unknown) {
  void AsyncStorage.setItem(PREFIX + key, JSON.stringify(value)).catch(() => undefined);
}

/** True when an error looks like "no internet" rather than a real server answer. */
export function isOffline(error: unknown) {
  const message = String((error as { message?: string } | null)?.message ?? error ?? '').toLowerCase();
  return message.includes('network') || message.includes('fetch') || message.includes('failed to') || message.includes('timeout') || message.includes('internet');
}

/** Only the last 10 watched videos are kept for offline viewing. */
export const OFFLINE_VIDEO_LIMIT = 10;
const WATCHED_KEY = 'watched-videos';

export async function offlineVideos(): Promise<FeedVideo[]> {
  return (await readCache<FeedVideo[]>(WATCHED_KEY)) ?? [];
}

export async function rememberWatched(video: FeedVideo) {
  const list = await offlineVideos();
  const next = [video, ...list.filter((item) => item.id !== video.id)].slice(0, OFFLINE_VIDEO_LIMIT);
  writeCache(WATCHED_KEY, next);
}
