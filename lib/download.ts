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
    toast('Adding Streamy watermark…');
    const url = await readyUrl(item);
    if (!url) { Alert.alert('Almost ready', 'Streamy is adding the watermark. Try Save again in a minute.'); return; }
    target = `${FileSystem.cacheDirectory}funtok-${item.bunny_video_id.replace(/[^\w-]/g, '')}.mp4`;
    const { status, uri } = await FileSystem.downloadAsync(url, target);
    if (status >= 400) throw new Error(String(status));
    await MediaLibrary.createAssetAsync(uri);
    toast('Saved to your gallery');
  } catch {
    Alert.alert('Couldn’t save the video', 'Check your internet and try again.');
  } finally {
    busy = false;
    if (target) void FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
  }
}
