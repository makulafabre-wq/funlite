import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useVideoPlayer, VideoView } from 'expo-video';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, TextInput } from '../components/AppText';
import { supabase } from '../lib/supabase';
import { compressVideo, mb, stopCompression } from '../lib/compress';
import { IMAGEKIT, IMAGEKIT_FOLDER, coverUrl, newImageKitId, uploadTicketUrl } from '../lib/videoSource';
import { clearDraft, readDraft, saveDraft } from '../lib/postDraft';
import { PostButton } from '../components/PostButton';
import { findEditedVideo, sendToEditor, type EditedVideo } from '../lib/editVideo';

const pink = '#FB2C5F';
const card = '#151618';
const muted = '#97989F';
const MAX_SECONDS = 180;
const BIG_MB = 100;
const CAPTION_MAX = 500;
const TAGS = ['#Kampala', '#Uganda', '#Comedy', '#Music', '#Dance', '#Food', '#Streamy'];

type Picked = { uri: string; mimeType?: string; fileName?: string; fileSize?: number; duration?: number };

const fromAsset = (a: ImagePicker.ImagePickerAsset): Picked => ({
  uri: a.uri,
  mimeType: a.mimeType ?? undefined,
  fileName: a.fileName ?? undefined,
  fileSize: a.fileSize ?? undefined,
  duration: a.duration ? a.duration / 1000 : undefined,
});
const fmtTime = (s?: number) => { if (!s || !isFinite(s)) return ''; const m = Math.floor(s / 60); const r = Math.round(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
const fmtSize = (b?: number) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : '');

/** Plays the chosen clip so people see exactly what they post. Tap to pause, tap the speaker to hear it. */
function Preview({ uri, onDuration }: { uri: string; onDuration: (s: number) => void }) {
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(false);
  const player = useVideoPlayer({ uri }, (p) => { p.loop = true; p.muted = true; p.play(); });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => { if (status === 'readyToPlay' && player.duration > 0) onDuration(player.duration); });
    return () => sub.remove();
  }, [player, onDuration]);
  useFocusEffect(useCallback(() => () => { try { player.pause(); } catch { /* released */ } }, [player]));
  const toggle = () => { if (paused) player.play(); else player.pause(); setPaused(!paused); };
  const toggleSound = () => { player.muted = sound; setSound(!sound); };
  return <View style={StyleSheet.absoluteFill}>
    <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    <Pressable style={StyleSheet.absoluteFill} onPress={toggle} accessibilityLabel={paused ? 'Play preview' : 'Pause preview'}>
      {paused && <View style={styles.playBadge}><Feather name="play" size={34} color="#fff" /></View>}
    </Pressable>
    <Pressable onPress={toggleSound} style={styles.soundBtn} hitSlop={10} accessibilityLabel={sound ? 'Mute preview' : 'Play preview sound'}>
      <Feather name={sound ? 'volume-2' : 'volume-x'} size={18} color="#fff" />
    </Pressable>
  </View>;
}

export default function UploadScreen() {
  const [asset, setAsset] = useState<Picked | null>(null);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('Kampala');
  const [soundName, setSoundName] = useState('Original sound');
  const [everyone, setEveryone] = useState(true);
  const [allowComments, setAllowComments] = useState(true);
  const [allowDuet, setAllowDuet] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [locating, setLocating] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const cancelled = useRef(false);
  const [phase, setPhase] = useState<'compress' | 'upload'>('upload');
  const [saving, setSaving] = useState('');
  const compressId = useRef<string | null>(null);
  const dirty = useRef(false);
  const { sound: soundParam } = useLocalSearchParams<{ sound?: string }>();
  const editStarted = useRef<number | null>(null);
  const [edited, setEdited] = useState<EditedVideo | null>(null);
  const [waitingEdit, setWaitingEdit] = useState(false);

  // Bring back a saved draft when the page opens. "Use this sound" wins over the draft's sound.
  useEffect(() => { void readDraft().then((d) => {
    if (d) {
      setAsset({ uri: d.uri, mimeType: d.mimeType, fileName: d.fileName, fileSize: d.fileSize, duration: d.duration });
      setCaption(d.caption); setLocation(d.location); setSoundName(d.soundName);
      setEveryone(d.everyone); setAllowComments(d.allowComments); setAllowDuet(d.allowDuet);
      setDraftNote('Draft restored');
    }
    if (soundParam) setSoundName(soundParam.slice(0, 80));
  }); }, [soundParam]);

  // Back from CapCut: look for the video it saved and offer it.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !editStarted.current) return;
      void findEditedVideo(editStarted.current).then((v) => { if (v) setEdited(v); });
    });
    return () => sub.remove();
  }, []);
  const editInCapCut = async () => {
    if (!asset) return;
    const started = await sendToEditor(asset.uri);
    if (started) { editStarted.current = started; setWaitingEdit(true); setEdited(null); }
  };
  const useEdited = () => {
    if (!edited) return;
    if (edited.duration && edited.duration > MAX_SECONDS + 1) { Alert.alert('Video too long', `Videos can be up to ${MAX_SECONDS / 60} minutes. Trim it in CapCut.`); return; }
    dirty.current = true; setAsset(edited); setEdited(null); setWaitingEdit(false); editStarted.current = null; setDraftNote('Edited video added');
  };
  const touch = <T,>(set: (v: T) => void) => (v: T) => { dirty.current = true; set(v); };

  const accept = (a: ImagePicker.ImagePickerAsset) => {
    const p = fromAsset(a);
    if (p.duration && p.duration > MAX_SECONDS + 1) { Alert.alert('Video too long', `Videos can be up to ${MAX_SECONDS / 60} minutes. Pick a shorter clip.`); return; }
    dirty.current = true; setAsset(p); setDraftNote('');
  };
  const choose = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert('Allow access', 'Streamy needs access to your videos to pick one. You can turn it on in Settings.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsEditing: Platform.OS === 'ios', videoMaxDuration: MAX_SECONDS, quality: 1 });
    if (!result.canceled && result.assets[0]) accept(result.assets[0]);
  };
  const record = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { Alert.alert('Allow camera', 'Streamy needs the camera to record. You can turn it on in Settings.'); return; }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], videoMaxDuration: MAX_SECONDS, quality: 1 });
    if (!result.canceled && result.assets[0]) accept(result.assets[0]);
  };
  const onDuration = useCallback((s: number) => setAsset((a) => (a && !a.duration ? { ...a, duration: s } : a)), []);

  const useMyLocation = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) { Alert.alert('Allow location', 'Turn on location for Streamy, or type the place yourself.'); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [place] = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      const name = [place?.district || place?.subregion || place?.city, place?.city && place?.district ? place.city : place?.country].filter(Boolean).join(', ');
      if (name) { dirty.current = true; setLocation(name); } else Alert.alert('Place not found', 'Type the place yourself.');
    } catch { Alert.alert('Could not find you', 'Check that location is on, or type the place yourself.'); }
    finally { setLocating(false); }
  };
  const addTag = (tag: string) => {
    if (caption.toLowerCase().includes(tag.toLowerCase())) return;
    const next = `${caption.trimEnd()}${caption.trim() ? ' ' : ''}${tag} `;
    if (next.length <= CAPTION_MAX) { dirty.current = true; setCaption(next); }
  };

  const keepDraft = async (leave: boolean) => {
    if (!asset) return;
    try {
      const saved = await saveDraft({ ...asset, caption, location, soundName, everyone, allowComments, allowDuet });
      setAsset((a) => (a ? { ...a, uri: saved.uri } : a));
      dirty.current = false;
      if (leave) goBack(); else setDraftNote('Draft saved on this phone');
    } catch { Alert.alert('Could not save draft', 'Your phone may be low on space.'); }
  };
  const goBack = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
  const leave = useCallback(() => {
    if (busy) { Alert.alert('Still posting', 'Wait for the upload to finish, or cancel it first.'); return true; }
    if (asset && dirty.current) {
      Alert.alert('Leave this post?', 'Save it as a draft to finish later.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => { void clearDraft(); goBack(); } },
        { text: 'Save draft', onPress: () => void keepDraft(true) },
      ]);
      return true;
    }
    goBack(); return true;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, asset, caption, location, soundName, everyone, allowComments, allowDuet]);
  useEffect(() => { const sub = BackHandler.addEventListener('hardwareBackPress', leave); return () => sub.remove(); }, [leave]);

  const cancelUpload = () => { cancelled.current = true; stopCompression(compressId.current); xhrRef.current?.abort(); };

  const post = async () => {
    if (!asset || busy) return;
    if (!supabase) { Alert.alert('Not connected', 'This app build is missing its Streamy connection. Build the app again with the Supabase secrets.'); return; }
    const { data: session } = await supabase.auth.getSession();
    if (!session.session) { router.push('/auth'); return; }
    const ticketUrl = uploadTicketUrl();
    if (!ticketUrl) { Alert.alert('Posting is not set up yet', 'Run the "Apply Funtok ImageKit posting" workflow, then build the app again.'); return; }
    cancelled.current = false; setBusy(true); setProgress(0); setSaving('');
    try {
      // 1. Shrink the video on the phone so it uploads faster and plays on less data.
      setPhase('compress');
      const small = await compressVideo(asset.uri, asset.fileSize, setProgress, (id) => { compressId.current = id; });
      compressId.current = null;
      if (cancelled.current) throw new Error('cancelled');
      if (!small.skipped && small.before && small.after) setSaving(`${mb(small.before)} → ${mb(small.after)}`);
      setPhase('upload'); setProgress(0);
      const ticketResponse = await fetch(ticketUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.session.access_token}` }, body: '{}' })
        .catch(() => { throw new Error('No internet. Connect and tap Post again — your post is still here.'); });
      if (ticketResponse.status === 401) throw new Error('Please sign in again, then post.');
      if (!ticketResponse.ok) throw new Error('Could not reach the Streamy upload service. Try again in a moment.');
      const ticket = await ticketResponse.json() as { token: string; expire: number; signature: string; publicKey: string; folder?: string };
      const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const form = new FormData();
      form.append('file', { uri: small.uri, name: `${name}.mp4`, type: small.skipped ? (asset.mimeType || 'video/mp4') : 'video/mp4' } as unknown as Blob);
      form.append('fileName', `${name}.mp4`);
      form.append('folder', ticket.folder || IMAGEKIT_FOLDER);
      form.append('useUniqueFileName', 'false');
      form.append('publicKey', ticket.publicKey);
      form.append('signature', ticket.signature);
      form.append('expire', String(ticket.expire));
      form.append('token', ticket.token);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open('POST', 'https://upload.imagekit.io/api/v1/files/upload');
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) setProgress(e.loaded / e.total); };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) { resolve(); return; }
          let message = 'Upload failed. Please try again.';
          try { message = (JSON.parse(xhr.responseText) as { message?: string }).message || message; } catch { /* not JSON */ }
          reject(new Error(message));
        };
        xhr.onabort = () => reject(new Error('cancelled'));
        xhr.onerror = () => reject(new Error('Upload stopped. Check your internet and tap Post again — your post is still here.'));
        xhr.send(form);
      });
      xhrRef.current = null;
      const videoId = newImageKitId(name);
      const hashtags = Array.from(new Set((caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.slice(1).toLowerCase())));
      const { error } = await supabase.from('videos').insert({
        user_id: session.session.user.id,
        bunny_video_id: videoId,
        bunny_cdn_url: IMAGEKIT,
        caption: caption.trim(),
        visibility: everyone ? 'public' : 'private',
        location: location.trim() || null,
        thumbnail_url: coverUrl(videoId),
        sound_name: soundName.trim() || 'Original sound',
        allow_comments: allowComments,
        allow_duet: allowDuet,
        hashtags,
      });
      if (error) throw new Error('Your video uploaded but could not be saved. Tap Post to try again.');
      await clearDraft();
      dirty.current = false;
      Alert.alert('Posted! 🎉', everyone ? 'Your video is on the Fun side. It may take a minute to play everywhere.' : 'Saved to your profile. Only you can see it.');
      goBack();
    } catch (error) {
      if (cancelled.current) setDraftNote('Upload cancelled');
      else Alert.alert('Could not post', error instanceof Error ? error.message : 'Please try again.');
    } finally { xhrRef.current = null; compressId.current = null; setBusy(false); setProgress(0); setPhase('upload'); }
  };

  const tooBig = (asset?.fileSize ?? 0) / 1024 / 1024 > BIG_MB;
  const pct = Math.round(progress * 100);

  return <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
    <View style={styles.header}>
      <Pressable onPress={leave} hitSlop={12} accessibilityLabel="Close"><Feather name="x" size={26} color="#fff" /></Pressable>
      <Text allowFontScaling={false} style={styles.title}>New post</Text>
      {asset && !busy ? <Pressable onPress={() => void keepDraft(false)} hitSlop={10}><Text allowFontScaling={false} style={styles.draftBtn}>Save draft</Text></Pressable> : <View style={{ width: 70 }} />}
    </View>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {asset ? <View style={styles.previewRow}>
          <View style={styles.preview}>
            <Preview key={asset.uri} uri={asset.uri} onDuration={onDuration} />
            {!!asset.duration && <Text allowFontScaling={false} style={styles.duration}>{fmtTime(asset.duration)}</Text>}
          </View>
          <View style={styles.previewSide}>
            <Text allowFontScaling={false} style={styles.fileName} numberOfLines={2}>{asset.fileName || 'Your video'}</Text>
            <Text allowFontScaling={false} style={styles.meta}>{[fmtTime(asset.duration), fmtSize(asset.fileSize)].filter(Boolean).join(' · ')}</Text>
            {tooBig && <Text allowFontScaling={false} style={styles.warn}>Big file. Streamy will make it smaller before posting.</Text>}
            {!!draftNote && <Text allowFontScaling={false} style={styles.note}>{draftNote}</Text>}
            <Pressable disabled={busy} onPress={() => void editInCapCut()} style={[styles.smallBtn, styles.editBtn]} accessibilityLabel="Edit in CapCut"><Feather name="scissors" size={15} color="#fff" /><Text allowFontScaling={false} style={styles.smallBtnText}>Edit in CapCut</Text></Pressable>
            <Pressable disabled={busy} onPress={() => void choose()} style={styles.smallBtn}><Feather name="film" size={15} color="#fff" /><Text allowFontScaling={false} style={styles.smallBtnText}>Change</Text></Pressable>
            <Pressable disabled={busy} onPress={() => void record()} style={styles.smallBtn}><Feather name="video" size={15} color="#fff" /><Text allowFontScaling={false} style={styles.smallBtnText}>Record new</Text></Pressable>
          </View>
        </View> : <View style={styles.pickRow}>
          <Pressable onPress={() => void record()} style={[styles.pick, { borderColor: pink }]}>
            <View style={[styles.pickIcon, { backgroundColor: pink }]}><Feather name="video" size={26} color="#fff" /></View>
            <Text allowFontScaling={false} style={styles.pickTitle}>Record</Text>
            <Text allowFontScaling={false} style={styles.pickHelp}>Up to 3 minutes</Text>
          </Pressable>
          <Pressable onPress={() => void choose()} style={styles.pick}>
            <View style={styles.pickIcon}><Feather name="image" size={26} color="#fff" /></View>
            <Text allowFontScaling={false} style={styles.pickTitle}>Gallery</Text>
            <Text allowFontScaling={false} style={styles.pickHelp}>Pick a video</Text>
          </Pressable>
        </View>}

        {edited ? <View style={styles.editCard}>
          <Feather name="check-circle" size={20} color="#5bd99d" />
          <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.editTitle}>Your edited video is ready</Text><Text allowFontScaling={false} style={styles.editHelp} numberOfLines={1}>{[edited.fileName, fmtTime(edited.duration)].filter(Boolean).join(' · ')}</Text></View>
          <Pressable onPress={useEdited} style={styles.editUse}><Text allowFontScaling={false} style={styles.smallBtnText}>Use it</Text></Pressable>
        </View> : waitingEdit && asset ? <View style={styles.editCard}>
          <Feather name="scissors" size={18} color={muted} />
          <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.editTitle}>Editing in CapCut</Text><Text allowFontScaling={false} style={styles.editHelp}>Export it in CapCut, then come back here.</Text></View>
          <Pressable onPress={() => void choose()} style={styles.editPick}><Text allowFontScaling={false} style={styles.smallBtnText}>Pick it</Text></Pressable>
        </View> : null}

        <Text allowFontScaling={false} style={styles.label}>Caption</Text>
        <TextInput allowFontScaling={false} value={caption} onChangeText={touch(setCaption)} placeholder="Say something about your video… add #tags" placeholderTextColor={muted} multiline maxLength={CAPTION_MAX} style={styles.caption} editable={!busy} />
        <View style={styles.captionFoot}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            {TAGS.map((t) => <Pressable key={t} onPress={() => addTag(t)} disabled={busy} style={styles.chip}><Text allowFontScaling={false} style={styles.chipText}>{t}</Text></Pressable>)}
          </ScrollView>
          <Text allowFontScaling={false} style={styles.counter}>{caption.length}/{CAPTION_MAX}</Text>
        </View>

        <View style={styles.group}>
          <View style={styles.row}>
            <Feather name="map-pin" size={18} color={muted} />
            <TextInput allowFontScaling={false} value={location} onChangeText={touch(setLocation)} placeholder="Add a place" placeholderTextColor={muted} style={styles.rowInput} editable={!busy} maxLength={80} />
            <Pressable onPress={() => void useMyLocation()} disabled={locating || busy} hitSlop={8}>{locating ? <ActivityIndicator color={pink} size="small" /> : <Text allowFontScaling={false} style={styles.link}>Use mine</Text>}</Pressable>
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Feather name="music" size={18} color={muted} />
            <TextInput allowFontScaling={false} value={soundName} onChangeText={touch(setSoundName)} placeholder="Sound name" placeholderTextColor={muted} style={styles.rowInput} editable={!busy} maxLength={80} />
          </View>
        </View>

        <Text allowFontScaling={false} style={styles.label}>Who can watch</Text>
        <View style={styles.segment}>
          {([['Everyone', true, 'globe'], ['Only me', false, 'lock']] as const).map(([label, value, icon]) => <Pressable key={label} disabled={busy} onPress={() => { dirty.current = true; setEveryone(value); }} style={[styles.segItem, everyone === value && styles.segOn]}>
            <Feather name={icon} size={15} color={everyone === value ? '#fff' : muted} /><Text allowFontScaling={false} style={[styles.segText, everyone === value && { color: '#fff' }]}>{label}</Text>
          </Pressable>)}
        </View>

        <View style={styles.group}>
          <View style={styles.row}><Feather name="message-circle" size={18} color={muted} /><Text allowFontScaling={false} style={styles.rowText}>Allow comments</Text><Switch value={allowComments} onValueChange={touch(setAllowComments)} disabled={busy} trackColor={{ true: pink, false: '#3a3b40' }} thumbColor="#fff" /></View>
          <View style={styles.divider} />
          <View style={styles.row}><Feather name="copy" size={18} color={muted} /><Text allowFontScaling={false} style={styles.rowText}>Allow duets</Text><Switch value={allowDuet} onValueChange={touch(setAllowDuet)} disabled={busy} trackColor={{ true: pink, false: '#3a3b40' }} thumbColor="#fff" /></View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>

    <View style={styles.footer}>
      {busy && !!saving && phase === 'upload' && <Text allowFontScaling={false} style={styles.savedNote}>Made smaller: {saving}</Text>}
      <PostButton
        ready={!!asset}
        busy={busy}
        progress={progress}
        label={phase === 'compress' ? (progress > 0 ? `Making it smaller ${pct}%` : 'Getting ready…') : progress >= 1 ? 'Finishing…' : progress > 0 ? `Posting… ${pct}%` : 'Getting ready…'}
        canCancel={phase === 'compress' || progress < 1}
        onPost={() => void post()}
        onCancel={cancelUpload}
      />
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)' },
  title: { color: '#fff', fontSize: 17, fontWeight: '800', fontFamily: 'display' },
  draftBtn: { color: pink, fontWeight: '700', fontSize: 14 },
  body: { padding: 16, paddingBottom: 28 },
  pickRow: { flexDirection: 'row', gap: 12 },
  pick: { flex: 1, height: 190, borderRadius: 18, backgroundColor: card, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', gap: 6 },
  pickIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#2a2b30', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  pickTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  pickHelp: { color: muted, fontSize: 12 },
  previewRow: { flexDirection: 'row', gap: 14 },
  preview: { width: 150, aspectRatio: 9 / 16, borderRadius: 14, backgroundColor: card, overflow: 'hidden' },
  playBadge: { position: 'absolute', top: '42%', alignSelf: 'center', width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  soundBtn: { position: 'absolute', right: 8, top: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  duration: { position: 'absolute', left: 8, bottom: 8, color: '#fff', fontSize: 11, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  previewSide: { flex: 1, gap: 8, paddingTop: 2 },
  fileName: { color: '#fff', fontWeight: '700', fontSize: 14 },
  meta: { color: muted, fontSize: 12 },
  warn: { color: '#F7BE2B', fontSize: 12 },
  note: { color: '#40CC6D', fontSize: 12 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, alignSelf: 'flex-start' },
  smallBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  editBtn: { backgroundColor: '#2a1836', borderWidth: 1, borderColor: '#A37AFF' },
  editCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: card, borderRadius: 14, padding: 12, marginTop: 14, borderWidth: 1, borderColor: 'rgba(163,122,255,0.35)' },
  editTitle: { color: '#fff', fontWeight: '800', fontSize: 14 },
  editHelp: { color: muted, fontSize: 12, marginTop: 2 },
  editUse: { backgroundColor: pink, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  editPick: { backgroundColor: '#2a2b30', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  label: { color: muted, fontSize: 12, fontWeight: '700', marginTop: 20, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.6 },
  caption: { color: '#fff', backgroundColor: card, borderRadius: 12, padding: 14, minHeight: 96, textAlignVertical: 'top', fontSize: 15 },
  captionFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  chip: { backgroundColor: 'rgba(251,44,95,0.12)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { color: pink, fontSize: 12, fontWeight: '700' },
  counter: { color: muted, fontSize: 11 },
  group: { backgroundColor: card, borderRadius: 12, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 52 },
  rowInput: { flex: 1, color: '#fff', fontSize: 15, paddingVertical: 10 },
  rowText: { flex: 1, color: '#fff', fontSize: 15 },
  link: { color: pink, fontWeight: '700', fontSize: 13 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: 44 },
  segment: { flexDirection: 'row', backgroundColor: card, borderRadius: 12, padding: 4, gap: 4 },
  segItem: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 9 },
  segOn: { backgroundColor: '#2a2b30' },
  segText: { color: muted, fontWeight: '700', fontSize: 14 },
  footer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: '#000' },
  post: { flexDirection: 'row', gap: 10, backgroundColor: pink, borderRadius: 14, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  postText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: '#2a2b30', overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: pink },
  busyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  busyText: { color: '#fff', fontWeight: '700' },
  cancel: { color: muted, fontWeight: '700' },
  savedNote: { color: '#40CC6D', fontSize: 12, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
});
