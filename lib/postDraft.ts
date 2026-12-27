import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

/** One saved draft of a post, kept on the phone until it is posted or thrown away. */
export type PostDraft = {
  uri: string;
  mimeType?: string;
  fileName?: string;
  fileSize?: number;
  duration?: number;
  caption: string;
  location: string;
  soundName: string;
  everyone: boolean;
  allowComments: boolean;
  allowDuet: boolean;
  savedAt: number;
};

const KEY = 'funtok.postDraft.v1';
const DIR = `${FileSystem.documentDirectory ?? ''}drafts/`;

export async function readDraft(): Promise<PostDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as PostDraft;
    const info = await FileSystem.getInfoAsync(draft.uri);
    if (!info.exists) { await AsyncStorage.removeItem(KEY); return null; }
    return draft;
  } catch { return null; }
}

/** Copies the video into the app's own folder so the phone can't clear it, then saves the details. */
export async function saveDraft(draft: Omit<PostDraft, 'savedAt'>): Promise<PostDraft> {
  let uri = draft.uri;
  if (FileSystem.documentDirectory && !uri.startsWith(DIR)) {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
    const old = await readDraft();
    const target = `${DIR}${Date.now().toString(36)}.mp4`;
    await FileSystem.copyAsync({ from: uri, to: target });
    if (old && old.uri.startsWith(DIR) && old.uri !== target) await FileSystem.deleteAsync(old.uri, { idempotent: true }).catch(() => undefined);
    uri = target;
  }
  const saved: PostDraft = { ...draft, uri, savedAt: Date.now() };
  await AsyncStorage.setItem(KEY, JSON.stringify(saved));
  return saved;
}

export async function clearDraft() {
  const old = await readDraft();
  if (old && old.uri.startsWith(DIR)) await FileSystem.deleteAsync(old.uri, { idempotent: true }).catch(() => undefined);
  await AsyncStorage.removeItem(KEY);
}
