import { readCache, rememberWatched, writeCache } from './offline';
import type { FeedVideo } from './feed';

/** Videos you bookmarked, kept on this phone (newest first). Saving also keeps the video for offline. */
const KEY = 'saved-videos';
let memory: FeedVideo[] | null = null;
const listeners = new Set<() => void>();

export async function savedVideos(): Promise<FeedVideo[]> {
  if (!memory) memory = (await readCache<FeedVideo[]>(KEY)) ?? [];
  return memory;
}

export async function isSaved(id: string) {
  return (await savedVideos()).some((v) => v.id === id);
}

export async function toggleSaved(video: FeedVideo): Promise<boolean> {
  const list = await savedVideos();
  const has = list.some((v) => v.id === video.id);
  memory = has ? list.filter((v) => v.id !== video.id) : [video, ...list].slice(0, 200);
  writeCache(KEY, memory);
  if (!has) void rememberWatched(video);
  listeners.forEach((l) => l());
  return !has;
}

export function onSavedChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
