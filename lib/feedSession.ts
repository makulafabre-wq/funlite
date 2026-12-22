import type { FeedVideo } from './feed';

/** The list the feed was showing when you tapped a card, so full screen can swipe through the same videos. */
let current: FeedVideo[] = [];
export function setFeedSession(list: FeedVideo[]) { current = list.slice(0, 80); }
export function getFeedSession() { return current; }
