import { Alert, Platform, ToastAndroid } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import type { FeedVideo } from './feed';
import { isImageKit, playUrl } from './videoSource';

/** Short message at the bottom of the screen (Android toast, alert elsewhere). */
export function toast(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert(message);
}

let busy = false;

/** Download a Funtok video and save it in the phone's gallery. */
export async function saveVideoToPhone(item: FeedVideo) {
  if (busy) { toast('Already saving a video…'); return; }
  if (!isImageKit(item.bunny_video_id)) { toast('This older video can’t be saved to your phone'); return; }
  busy = true;
  let target: string | null = null;
  try {
    const perm = await MediaLibrary.requestPermissionsAsync(true, ['video']);
    if (!perm.granted) {
      Alert.alert('Allow Funtok to save videos', 'Turn on Photos and videos for Funtok in your phone settings, then try again.');
      return;
    }
    toast('Saving video…');
    target = `${FileSystem.cacheDirectory}funtok-${item.bunny_video_id.replace(/[^\w-]/g, '')}.mp4`;
    const { status, uri } = await FileSystem.downloadAsync(playUrl(item.bunny_video_id), target);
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
