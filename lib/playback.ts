import { useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';
import type { VideoPlayer } from 'expo-video';

/**
 * Watches a video player: `buffering` is true while it waits for data, and `progress`
 * (0 to 1) moves the thin progress line without redrawing the whole post.
 */
export function usePlayback(player: VideoPlayer | null) {
  const progress = useRef(new Animated.Value(0)).current;
  const [buffering, setBuffering] = useState(false);
  useEffect(() => {
    if (!player) return;
    progress.setValue(0);
    try { player.timeUpdateEventInterval = 0.25; } catch { /* player closed */ }
    const time = player.addListener('timeUpdate', ({ currentTime }) => {
      let d = 0;
      try { d = player.duration; } catch { /* player closed */ }
      if (d > 0) progress.setValue(Math.min(1, Math.max(0, currentTime / d)));
    });
    const status = player.addListener('statusChange', ({ status }) => setBuffering(status === 'loading'));
    return () => { time.remove(); status.remove(); };
  }, [player]);
  return { progress, buffering };
}
