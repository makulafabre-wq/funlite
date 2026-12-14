import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import * as tus from 'tus-js-client';

const pink = '#fe2c55';
export default function UploadScreen() {
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('Kampala');
  const [soundName, setSoundName] = useState('Original sound');
  const [allowComments, setAllowComments] = useState(true);
  const [allowDuet, setAllowDuet] = useState(true);
  const [busy, setBusy] = useState(false);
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
    const ticketUrl = process.env.EXPO_PUBLIC_UPLOAD_TICKET_URL;
    if (!ticketUrl) { Alert.alert('Upload not configured', 'Set EXPO_PUBLIC_UPLOAD_TICKET_URL to a secure service that creates Bunny upload tickets. Keep the Bunny API key on the server, never in the app.'); return; }
    setBusy(true);
    try {
      const ticketResponse = await fetch(ticketUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session.access_token}` }, body: JSON.stringify({ title: caption.trim() || asset.fileName || 'Funtok video' }) });
      if (!ticketResponse.ok) throw new Error('Could not get a secure upload ticket.');
      const ticket = await ticketResponse.json() as { videoId: string; libraryId: string; signature: string; expire: number; uploadUrl?: string };
      await new Promise<void>((resolve, reject) => {
        const upload = new tus.Upload(asset as unknown as Blob, {
          endpoint: ticket.uploadUrl || 'https://video.bunnycdn.com/tusupload',
          retryDelays: [0, 3000, 5000, 10000],
          metadata: { title: caption.trim() || asset.fileName || 'Funtok video' },
          headers: {
            AuthorizationSignature: ticket.signature,
            AuthorizationExpire: String(ticket.expire),
            VideoId: ticket.videoId,
            LibraryId: ticket.libraryId,
          },
          onError: (error) => reject(error),
          onSuccess: () => resolve(),
        });
        upload.start();
      });
      const cdn = 'https://vz-e91c29a7-705.b-cdn.net';
      const hashtags = (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.slice(1).toLowerCase());
      const { error } = await supabase.from('videos').insert({
        user_id: session.session.user.id,
        bunny_video_id: ticket.videoId,
        bunny_cdn_url: cdn,
        caption: caption.trim(),
        visibility: 'public',
        location,
        thumbnail_url: `${cdn}/${ticket.videoId}/thumbnail.jpg`,
        sound_name: soundName,
        allow_comments: allowComments,
        allow_duet: allowDuet,
        hashtags,
      });
      if (error) throw error;
      Alert.alert('Posted!', 'Your video is on the Fun Side. It may take a moment to process.'); router.replace('/');
    } catch (error) { Alert.alert('Could not post', error instanceof Error ? error.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  return <SafeAreaView style={styles.page} edges={['top','bottom']}><View style={styles.header}><Pressable onPress={() => router.back()}><Text style={styles.back}>‹</Text></Pressable><Text style={styles.title}>Create a video</Text></View><View style={styles.body}>
    <Pressable onPress={() => void choose()} style={styles.preview}>{asset ? <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} /> : <><Text style={styles.camera}>＋</Text><Text style={styles.choose}>Choose a video</Text><Text style={styles.helper}>Select a clip from your library</Text></>}</Pressable>
    <TextInput value={caption} onChangeText={setCaption} placeholder="Add a caption..." placeholderTextColor="#8b8b8b" multiline maxLength={500} style={styles.caption} />
    <TextInput value={location} onChangeText={setLocation} placeholder="Add location" placeholderTextColor="#8b8b8b" style={styles.field} />
    <TextInput value={soundName} onChangeText={setSoundName} placeholder="Sound name" placeholderTextColor="#8b8b8b" style={styles.field} />
    <View style={styles.options}>
      <Pressable onPress={() => setAllowComments((v) => !v)} style={styles.option}><Text style={[styles.check, allowComments && styles.checked]}>{allowComments ? '✓' : ''}</Text><Text style={styles.optionText}>Allow comments</Text></Pressable>
      <Pressable onPress={() => setAllowDuet((v) => !v)} style={styles.option}><Text style={[styles.check, allowDuet && styles.checked]}>{allowDuet ? '✓' : ''}</Text><Text style={styles.optionText}>Allow duets</Text></Pressable>
    </View>
    {!!asset && <Text style={styles.file}>{asset.fileName || 'Video selected'} · {(asset.fileSize ? asset.fileSize / 1024 / 1024 : 0).toFixed(1)} MB</Text>}
    <Pressable onPress={() => void choose()} style={styles.secondary}><Text style={styles.secondaryText}>{asset ? 'Choose another video' : 'Browse videos'}</Text></Pressable>
    <Pressable disabled={!asset || busy} onPress={() => void post()} style={[styles.post, (!asset || busy) && { opacity: 0.5 }]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.postText}>Post to Funtok</Text>}</Pressable>
  </View></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080808' }, header: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#333' }, back: { color: '#fff', fontSize: 35 }, title: { color: '#fff', fontSize: 18, fontWeight: '800' }, body: { padding: 20, flex: 1 }, preview: { height: 360, borderRadius: 18, backgroundColor: '#1e1e1e', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, camera: { color: pink, fontSize: 48 }, choose: { color: '#fff', fontSize: 18, fontWeight: '800', marginTop: 8 }, helper: { color: '#aaa', marginTop: 6 },
  caption: { color: '#fff', backgroundColor: '#1e1e1e', borderRadius: 12, padding: 14, marginTop: 18, minHeight: 80, textAlignVertical: 'top' }, field: { color: '#fff', backgroundColor: '#1e1e1e', borderRadius: 10, paddingHorizontal: 14, minHeight: 44, marginTop: 8 }, options: { flexDirection: 'row', gap: 18, marginTop: 12 }, option: { flexDirection: 'row', alignItems: 'center', gap: 7 }, check: { width: 20, height: 20, borderRadius: 5, borderWidth: 1, borderColor: '#777', color: pink, textAlign: 'center', lineHeight: 18 }, checked: { borderColor: pink }, optionText: { color: '#ddd', fontSize: 12 },
  file: { color: '#aaa', marginTop: 10 }, secondary: { alignSelf: 'center', padding: 14 }, secondaryText: { color: '#fff', fontWeight: '700' }, post: { backgroundColor: pink, borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 'auto' }, postText: { color: '#fff', fontWeight: '900', fontSize: 16 },
});
