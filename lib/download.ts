import { Alert, Platform, ToastAndroid } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import type { FeedVideo } from './feed';
import { isImageKit, playUrl } from './videoSource';

const b64 = (t: string) => encodeURIComponent(btoa(String.fromCharCode(...new TextEncoder().encode(t))));
/** Streamy watermark: FT logo top-left, @username under it. Added by ImageKit, sized to the video. */
function marked(item: FeedVideo, logo: boolean) {
  const name = b64(`@${item.profiles?.username ?? 'streamy'}`);
  const text = `l-text,ie-${name},fs-bw_div_30,co-FFFFFF,tg-b,bg-00000050,pa-6_14,r-20,lx-bw_mul_0.045,ly-bh_mul_0.03_add_bw_mul_0.13,l-end`;
  const img = 'l-image,i-funtok@@brand@@watermark.png,w-bw_mul_0.3,lx-bw_mul_0.04,ly-bh_mul_0.03,l-end:';
  return `${playUrl(item.bunny_video_id)}?tr=${logo ? img : ''}${text}`;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** ImageKit sends the plain video until the watermark is ready, so wait a little for it. */
async function readyUrl(item: FeedVideo) {
  for (const logo of [true, false]) {
    const url = marked(item, logo);
    for (let i = 0; i < 6; i++) {
      const res = await fetch(url, { method: 'HEAD' }).catch(() => null);
      if (!res) throw new Error('offline');
      if (res.status >= 400) break;
      if (!res.url || res.url.includes('l-end')) return url;
      await wait(3000);
    }
  }
  return null;
}

/** Short message at the bottom of the screen (Android toast, alert elsewhere). */
export function toast(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert(message);
}

let busy = false;

/** Saving progress for the on-screen pill: null = hidden, -1 = starting, 0..1 = downloaded share. */
type Listener = (p: number | null) => void;
const listeners = new Set<Listener>();
let current: number | null = null;
function setSaving(p: number | null) { current = p; listeners.forEach((l) => l(p)); }
export function onSaveProgress(l: Listener) { listeners.add(l); l(current); return () => { listeners.delete(l); }; }
let job: FileSystem.DownloadResumable | null = null;
let stopped = false;
/** Stop the video that is being saved. */
export function cancelSave() { stopped = true; void job?.pauseAsync().catch(() => undefined); setSaving(null); }

/** Download a Streamy video and save it in the phone's gallery. */
export async function saveVideoToPhone(item: FeedVideo) {
  if (busy) { toast('Already saving a video…'); return; }
  if (!isImageKit(item.bunny_video_id)) { toast('This older video can’t be saved to your phone'); return; }
  busy = true;
  let target: string | null = null;
  try {
    const perm = await MediaLibrary.requestPermissionsAsync(true, ['video']);
    if (!perm.granted) {
      Alert.alert('Allow Streamy to save videos', 'Turn on Photos and videos for Streamy in your phone settings, then try again.');
      return;
    }
    stopped = false;
    setSaving(-1);
    const url = await readyUrl(item);
    if (stopped) return;
    if (!url) { Alert.alert('Almost ready', 'This video is still getting ready. Try Save again in a minute.'); return; }
    target = `${FileSystem.cacheDirectory}streamy-${item.bunny_video_id.replace(/[^\w-]/g, '')}.mp4`;
    job = FileSystem.createDownloadResumable(url, target, {}, ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      if (!stopped) setSaving(totalBytesExpectedToWrite > 0 ? Math.min(1, totalBytesWritten / totalBytesExpectedToWrite) : -1);
    });
    const res = await job.downloadAsync();
    if (stopped) return;
    if (!res || res.status >= 400) throw new Error(String(res?.status ?? 'stopped'));
    setSaving(1);
    await MediaLibrary.createAssetAsync(res.uri);
    toast('Saved to your gallery');
  } catch {
    if (!stopped) Alert.alert('Couldn’t save the video', 'Check your internet and try again.');
  } finally {
    busy = false;
    job = null;
    setSaving(null);
    if (target) void FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
  }
}
