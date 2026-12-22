import { readCache, writeCache } from './offline';
import type { FeedVideo } from './feed';

/**
 * What this phone's viewer enjoys, learned from watching, glowing and "Not interested".
 * Kept on the phone only. Vibes uses it to order videos for each person.
 */
type Taste = {
  tags: Record<string, number>;
  creators: Record<string, number>;
  seen: Record<string, number>; // video id -> last time watched (ms)
  hidden: string[]; // videos marked "Not interested"
};
const KEY = 'taste-v1';
let memory: Taste | null = null;
const listeners = new Set<() => void>();

async function load(): Promise<Taste> {
  if (!memory) memory = (await readCache<Taste>(KEY)) ?? { tags: {}, creators: {}, seen: {}, hidden: [] };
  return memory;
}
function trim(map: Record<string, number>, max: number) {
  const keys = Object.keys(map);
  if (keys.length <= max) return map;
  return Object.fromEntries(Object.entries(map).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, max));
}
function save(t: Taste) {
  t.tags = trim(t.tags, 300);
  t.creators = trim(t.creators, 300);
  const seen = Object.entries(t.seen).sort((a, b) => b[1] - a[1]).slice(0, 600);
  t.seen = Object.fromEntries(seen);
  t.hidden = t.hidden.slice(-500);
  memory = t;
  writeCache(KEY, t);
}

export function tagsOf(v: FeedVideo): string[] {
  const fromCaption = (v.caption ?? '').match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return Array.from(new Set([...(v.hashtags ?? []), ...fromCaption].map((t) => t.replace(/^#/, '').toLowerCase()).filter(Boolean)));
}

function nudge(t: Taste, v: FeedVideo, amount: number) {
  for (const tag of tagsOf(v)) t.tags[tag] = Math.max(-10, Math.min(20, (t.tags[tag] ?? 0) + amount));
  t.creators[v.user_id] = Math.max(-10, Math.min(20, (t.creators[v.user_id] ?? 0) + amount));
}

/** Called when someone stops watching a video. */
export async function noteWatch(v: FeedVideo, seconds: number, percent: number) {
  const t = await load();
  t.seen[v.id] = Date.now();
  const amount = percent >= 80 ? 1 : percent >= 40 ? 0.4 : seconds < 2 ? -0.3 : 0.1;
  nudge(t, v, amount);
  save(t);
}

export async function noteGlow(v: FeedVideo, on: boolean) {
  const t = await load();
  nudge(t, v, on ? 1.5 : -1.5);
  save(t);
}

/** "Not interested": hide this video and show less from this creator and these tags. */
export async function notInterested(v: FeedVideo) {
  const t = await load();
  if (!t.hidden.includes(v.id)) t.hidden.push(v.id);
  nudge(t, v, -2);
  t.creators[v.user_id] = Math.max(-10, (t.creators[v.user_id] ?? 0) - 2);
  save(t);
  listeners.forEach((l) => l());
}

export function onTasteHidden(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function hiddenIds() { return new Set((await load()).hidden); }

const HOUR = 3_600_000;

/**
 * Orders videos for Vibes: what's good (watched to the end, glowing), what's fresh,
 * what matches your taste, people in your crews, a few brand-new videos to give them a chance,
 * and never the same creator twice in a row. Videos you've already seen go to the back.
 */
export async function rankVibes(candidates: FeedVideo[], crew: Set<string>, now = Date.now()): Promise<FeedVideo[]> {
  const t = await load();
  const hidden = new Set(t.hidden);
  const pool = candidates.filter((v) => !hidden.has(v.id));
  if (!pool.length) return [];
  const maxTrend = Math.max(1, ...pool.map((v) => Number((v as { trending_score?: number }).trending_score) || 0));
  const scored = pool.map((v) => {
    const extra = v as FeedVideo & { trending_score?: number; completion_rate?: number; created_at?: string; boost_until?: string | null };
    const ageH = extra.created_at ? Math.max(0, (now - Date.parse(extra.created_at)) / HOUR) : 999;
    const tags = tagsOf(v);
    const tagTaste = tags.length ? tags.reduce((s, tag) => s + (t.tags[tag] ?? 0), 0) / tags.length : 0;
    const creatorTaste = t.creators[v.user_id] ?? 0;
    let score =
      0.35 * ((Number(extra.trending_score) || 0) / maxTrend) +
      0.20 * Math.pow(0.5, ageH / 72) +
      0.15 * Math.min(1, (Number(extra.completion_rate) || 0) / 100) +
      0.06 * Math.max(-3, Math.min(5, tagTaste)) +
      0.04 * Math.max(-5, Math.min(5, creatorTaste)) +
      (crew.has(v.user_id) ? 0.15 : 0) +
      (extra.boost_until && Date.parse(extra.boost_until) > now ? 0.2 : 0) +
      Math.random() * 0.12;
    const seenAt = t.seen[v.id];
    if (seenAt) score *= now - seenAt < 72 * HOUR ? 0.2 : 0.6;
    const fresh = ageH < 48 && (v.views_count ?? 0) < 30;
    return { v, score, fresh, seen: Boolean(seenAt) };
  });

  // Unseen first, then seen, each best-first.
  scored.sort((a, b) => Number(a.seen) - Number(b.seen) || b.score - a.score);
  const out: FeedVideo[] = [];
  const left = [...scored];
  while (left.length) {
    const recent = out.slice(-6).map((v) => v.user_id);
    const last = out[out.length - 1]?.user_id;
    const wantFresh = out.length % 5 === 4; // every 5th spot tries a brand-new video
    let i = wantFresh ? left.findIndex((s) => s.fresh && s.v.user_id !== last) : -1;
    if (i < 0) i = left.findIndex((s) => s.v.user_id !== last && recent.filter((u) => u === s.v.user_id).length < 2);
    if (i < 0) i = 0;
    out.push(left.splice(i, 1)[0].v);
  }
  return out;
}
