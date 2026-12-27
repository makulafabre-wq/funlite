import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/AppText';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { IMAGEKIT, IMAGEKIT_FOLDER, coverUrl, newImageKitId, uploadTicketUrl } from '../lib/videoSource';

const pink = '#FB2C5F';
export default function UploadScreen() {
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('Kampala');
  const [soundName, setSoundName] = useState('Original sound');
  const [allowComments, setAllowComments] = useState(true);
  const [allowDuet, setAllowDuet] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const choose = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Permission needed', 'Allow photo access to choose a video.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: true, videoMaxDuration: 180, quality: 1 });
    if (!result.canceled) setAsset(result.assets[0] ?? null);
  };
  const post = async () => {
    if (!asset || !supabase) return;
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) { router.push('/auth'); return; }
    const ticketUrl = uploadTicketUrl();
    if (!ticketUrl) { Alert.alert('Posting is not set up yet', 'Run the "Apply Funtok ImageKit posting" workflow, then build the app again.'); return; }
    setBusy(true); setProgress(0);
    try {
      const ticketResponse = await fetch(ticketUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session.access_token}` }, body: '{}' });
      if (ticketResponse.status === 401) throw new Error('Please sign in again, then post.');
      if (!ticketResponse.ok) throw new Error('Could not reach the Funtok upload service. Check your internet and try again.');
      const ticket = await ticketResponse.json() as { token: string; expire: number; signature: string; publicKey: string; folder?: string };
      const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const form = new FormData();
      form.append('file', { uri: asset.uri, name: `${name}.mp4`, type: asset.mimeType || 'video/mp4' } as unknown as Blob);
      form.append('fileName', `${name}.mp4`);
      form.append('folder', ticket.folder || IMAGEKIT_FOLDER);
      form.append('useUniqueFileName', 'false');
      form.append('publicKey', ticket.publicKey);
      form.append('signature', ticket.signature);
      form.append('expire', String(ticket.expire));
      form.append('token', ticket.token);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', 'https://upload.imagekit.io/api/v1/files/upload');
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) setProgress(e.loaded / e.total); };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) { resolve(); return; }
          let message = 'Upload failed. Please try again.';
          try { message = (JSON.parse(xhr.responseText) as { message?: string }).message || message; } catch { /* not JSON */ }
          reject(new Error(message));
        };
        xhr.onerror = () => reject(new Error('Upload stopped. Check your internet and try again.'));
        xhr.send(form);
      });
      const videoId = newImageKitId(name);
      const hashtags = (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.slice(1).toLowerCase());
      const { error } = await supabase.from('videos').insert({
        user_id: session.session.user.id,
        bunny_video_id: videoId,
        bunny_cdn_url: IMAGEKIT,
        caption: caption.trim(),
        visibility: 'public',
        location,
        thumbnail_url: coverUrl(videoId),
        sound_name: soundName,
        allow_comments: allowComments,
        allow_duet: allowDuet,
        hashtags,
      });
      if (error) throw error;
      Alert.alert('Posted!', 'Your video is on the Fun Side.'); if (router.canGoBack()) router.back(); else router.replace('/');
    } catch (error) { Alert.alert('Could not post', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); setProgress(0); }
  };
  return <SafeAreaView style={styles.page} edges={['top','bottom']}><View style={styles.header}><Pressable onPress={() => router.back()}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable><Text allowFontScaling={false} style={styles.title}>Create a video</Text></View><View style={styles.body}>
    <Pressable onPress={() => void choose()} style={styles.preview}>{asset ? <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} /> : <><Text allowFontScaling={false} style={styles.camera}>＋</Text><Text allowFontScaling={false} style={styles.choose}>Choose a video</Text><Text allowFontScaling={false} style={styles.helper}>Select a clip from your library</Text></>}</Pressable>
    <TextInput allowFontScaling={false} value={caption} onChangeText={setCaption} placeholder="Add a caption..." placeholderTextColor="#97989F" multiline maxLength={500} style={styles.caption} />
    <TextInput allowFontScaling={false} value={location} onChangeText={setLocation} placeholder="Add location" placeholderTextColor="#97989F" style={styles.field} />
    <TextInput allowFontScaling={false} value={soundName} onChangeText={setSoundName} placeholder="Sound name" placeholderTextColor="#97989F" style={styles.field} />
    <View style={styles.options}>
      <Pressable onPress={() => setAllowComments((v) => !v)} style={styles.option}><Text allowFontScaling={false} style={[styles.check, allowComments && styles.checked]}>{allowComments ? '✓' : ''}</Text><Text allowFontScaling={false} style={styles.optionText}>Allow comments</Text></Pressable>
      <Pressable onPress={() => setAllowDuet((v) => !v)} style={styles.option}><Text allowFontScaling={false} style={[styles.check, allowDuet && styles.checked]}>{allowDuet ? '✓' : ''}</Text><Text allowFontScaling={false} style={styles.optionText}>Allow duets</Text></Pressable>
    </View>
    {!!asset && <Text allowFontScaling={false} style={styles.file}>{asset.fileName || 'Video selected'} · {(asset.fileSize ? asset.fileSize / 1024 / 1024 : 0).toFixed(1)} MB</Text>}
    <Pressable onPress={() => void choose()} style={styles.secondary}><Text allowFontScaling={false} style={styles.secondaryText}>{asset ? 'Choose another video' : 'Browse videos'}</Text></Pressable>
    <Pressable disabled={!asset || busy} onPress={() => void post()} style={[styles.post, (!asset || busy) && { opacity: 0.5 }]}>{busy ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><ActivityIndicator color="#fff" /><Text allowFontScaling={false} style={styles.postText}>{progress > 0 && progress < 1 ? `Uploading ${Math.round(progress * 100)}%` : 'Posting...'}</Text></View> : <Text allowFontScaling={false} style={styles.postText}>Post to Funtok</Text>}</Pressable>
  </View></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' }, header: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)' }, back: { color: '#fff', fontSize: 35 }, title: { color: '#fff', fontSize: 18, fontWeight: '800' }, body: { padding: 20, flex: 1 }, preview: { height: 360, borderRadius: 18, backgroundColor: '#151618', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, camera: { color: pink, fontSize: 48 }, choose: { color: '#fff', fontSize: 18, fontWeight: '800', marginTop: 8 }, helper: { color: '#97989F', marginTop: 6 },
  caption: { color: '#fff', backgroundColor: '#151618', borderRadius: 12, padding: 14, marginTop: 18, minHeight: 80, textAlignVertical: 'top' }, field: { color: '#fff', backgroundColor: '#151618', borderRadius: 10, paddingHorizontal: 14, minHeight: 44, marginTop: 8 }, options: { flexDirection: 'row', gap: 18, marginTop: 12 }, option: { flexDirection: 'row', alignItems: 'center', gap: 7 }, check: { width: 20, height: 20, borderRadius: 5, borderWidth: 1, borderColor: '#97989F', color: pink, textAlign: 'center', lineHeight: 18 }, checked: { borderColor: pink }, optionText: { color: '#ddd', fontSize: 12 },
  file: { color: '#97989F', marginTop: 10 }, secondary: { alignSelf: 'center', padding: 14 }, secondaryText: { color: '#fff', fontWeight: '700' }, post: { backgroundColor: pink, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 'auto' }, postText: { color: '#fff', fontWeight: '900', fontSize: 16 },
});
