import { supabase } from './supabase';
import type { FeedVideo } from './feed';
import { noteWatch } from './taste';

/** Saves a real view (how long and how much was watched) and teaches Vibes what you like. */
export function recordWatch(v: FeedVideo, seconds: number, duration: number | undefined) {
  if (seconds < 1.5) return;
  const percent = duration && duration > 0 ? Math.min(100, (seconds / duration) * 100) : 0;
  void noteWatch(v, seconds, percent);
  if (supabase) void supabase.rpc('record_view', { _video_id: v.id, _watch_duration: Math.min(600, seconds), _watched_percent: percent }).then(() => undefined, () => undefined);
}
