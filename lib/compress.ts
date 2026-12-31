import { Video } from 'react-native-compressor';
import * as FileSystem from 'expo-file-system/legacy';

/**
 * Shrinks a video on the phone before it is posted, the way TikTok does:
 * 720p, about 2.5 Mbps. A 1-minute phone video goes from about 100 MB to about 20 MB.
 * Everything runs on the phone, so it is free. If anything goes wrong we post the original.
 */
const MAX_EDGE = 1280;          // long side of the video; the short side becomes about 720
const BITRATE = 2_500_000;      // bits per second
const SKIP_UNDER_MB = 6;        // small clips are already light; don't touch them

async function sizeOf(uri: string): Promise<number | undefined> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && 'size' in info ? info.size : undefined;
  } catch { return undefined; }
}

export type Compressed = { uri: string; before?: number; after?: number; skipped: boolean };

export async function compressVideo(
  uri: string,
  knownSize: number | undefined,
  onProgress: (p: number) => void,
  onCancelId: (id: string) => void,
): Promise<Compressed> {
  const before = knownSize ?? (await sizeOf(uri));
  if (before !== undefined && before < SKIP_UNDER_MB * 1024 * 1024) return { uri, before, after: before, skipped: true };
  try {
    const out = await Video.compress(uri, {
      compressionMethod: 'manual',
      maxSize: MAX_EDGE,
      bitrate: BITRATE,
      progressDivider: 5,
      getCancellationId: onCancelId,
    }, (p) => onProgress(Math.max(0, Math.min(1, p))));
    const result = out.startsWith('file://') || out.startsWith('content://') ? out : `file://${out}`;
    const after = await sizeOf(result);
    // Some videos are already well compressed; keep whichever file is smaller.
    if (after === undefined || (before !== undefined && after >= before)) return { uri, before, after: before, skipped: true };
    return { uri: result, before, after, skipped: false };
  } catch (e) {
    if (String((e as Error)?.message ?? e).toLowerCase().includes('cancel')) throw new Error('cancelled');
    return { uri, before, after: before, skipped: true };
  }
}

export function stopCompression(id: string | null) {
  if (id) { try { Video.cancelCompression(id); } catch { /* already finished */ } }
}

export function mb(bytes?: number) {
  if (!bytes) return '';
  return `${(bytes / 1024 / 1024).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`;
}
