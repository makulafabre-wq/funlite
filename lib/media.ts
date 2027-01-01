import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/** Download a file into the app and open the phone's own "open with / share" sheet — no browser. */
export async function openFileNatively(url: string, name?: string | null) {
  try {
    const safe = (name || url.split('?')[0].split('/').pop() || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
    const target = `${FileSystem.cacheDirectory}${Date.now()}_${safe}`;
    const { uri, status } = await FileSystem.downloadAsync(url, target);
    if (status >= 400) throw new Error(String(status));
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { dialogTitle: name || 'Open file' });
    else Alert.alert('Saved', 'The file was saved inside Streamy.');
  } catch {
    Alert.alert('Could not open file', 'Check your internet and try again.');
  }
}
