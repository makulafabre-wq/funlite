import { Alert, Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';

/**
 * Edit in CapCut: hand the picked video to CapCut (or any video editor the
 * person picks), then, when they come back to Streamy, find the video CapCut
 * saved to the gallery so they can post it with one tap.
 */
export type EditedVideo = { uri: string; fileName?: string; fileSize?: number; duration?: number; mimeType?: string };

const CAPCUT_STORE = 'market://details?id=com.lemon.lvoverseas';

export async function sendToEditor(uri: string): Promise<number | null> {
  try {
    if (!(await Sharing.isAvailableAsync())) { Alert.alert('Can’t open editors', 'This phone can’t share videos to other apps.'); return null; }
    const started = Date.now();
    await Sharing.shareAsync(uri, { mimeType: 'video/mp4', dialogTitle: 'Edit in CapCut' });
    return started;
  } catch {
    Alert.alert('Couldn’t open the editor', 'Try again, or install CapCut.', [
      { text: 'Cancel', style: 'cancel' },
      ...(Platform.OS === 'android' ? [{ text: 'Get CapCut', onPress: () => void Linking.openURL(CAPCUT_STORE).catch(() => undefined) }] : []),
    ]);
    return null;
  }
}

/** The newest video saved to the gallery after `since` (ms), e.g. CapCut's export. */
export async function findEditedVideo(since: number): Promise<EditedVideo | null> {
  try {
    const perm = await MediaLibrary.requestPermissionsAsync(false, ['video']);
    if (!perm.granted) return null;
    const page = await MediaLibrary.getAssetsAsync({ mediaType: MediaLibrary.MediaType.video, sortBy: [[MediaLibrary.SortBy.creationTime, false]], first: 1, createdAfter: since - 5000 });
    const asset = page.assets[0];
    if (!asset) return null;
    const info = await MediaLibrary.getAssetInfoAsync(asset);
    const uri = info.localUri || asset.uri;
    let fileSize: number | undefined;
    try { const f = await FileSystem.getInfoAsync(uri); if (f.exists && 'size' in f) fileSize = f.size; } catch { /* size is optional */ }
    return { uri, fileName: asset.filename, duration: asset.duration || undefined, fileSize, mimeType: 'video/mp4' };
  } catch {
    return null;
  }
}
