import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import { Text } from './AppText';
import { supabase } from '../lib/supabase';

const PINK = '#FB2C5F';
const FG = '#F8F8F8';
const MUTED = '#97989F';

export const mmss = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Upload a local file to chat storage; returns the storage path saved on the message. */
export async function uploadChatFile(cid: string, me: string, uri: string, name: string, mime: string) {
  if (!supabase) throw new Error('offline');
  const path = `${cid}/${me}/${Date.now()}_${name.replace(/[^\w.-]+/g, '_').slice(-60)}`;
  const buffer = await (await fetch(uri)).arrayBuffer();
  const { error } = await supabase.storage.from('chat-media').upload(path, buffer, { contentType: mime });
  if (error) throw error;
  return path;
}

export async function pickDocument() {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  if ((a.size ?? 0) > 50 * 1024 * 1024) throw new Error('too-big');
  return { uri: a.uri, name: a.name || 'file', mime: a.mimeType || 'application/octet-stream' };
}

/** Current position as a message text that the web app shows as a normal link too. */
export async function currentLocationText(): Promise<string | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const lat = pos.coords.latitude.toFixed(6); const lng = pos.coords.longitude.toFixed(6);
  return `📍 Location\nhttps://maps.google.com/?q=${lat},${lng}`;
}
export function parseLocation(text: string) {
  const m = /^📍 Location\nhttps:\/\/maps\.google\.com\/\?q=(-?[\d.]+),(-?[\d.]+)/.exec(text);
  return m ? { lat: m[1], lng: m[2] } : null;
}
export function LocationCard({ lat, lng, onLongPress }: { lat: string; lng: string; onLongPress: () => void }) {
  const open = () => { void Linking.openURL(`geo:${lat},${lng}?q=${lat},${lng}(Shared%20location)`).catch(() => Linking.openURL(`https://maps.google.com/?q=${lat},${lng}`)); };
  return <Pressable onPress={open} onLongPress={onLongPress} style={styles.location}>
    <View style={styles.pin}><Feather name="map-pin" size={22} color="#fff" /></View>
    <View style={{ flex: 1 }}><Text allowFontScaling={false} style={styles.locTitle}>Shared location</Text><Text allowFontScaling={false} style={styles.locSub}>Tap to open in Maps</Text></View>
  </Pressable>;
}

/** Plays a voice note inside the chat bubble. */
export function VoicePlayer({ uri, mine }: { uri: string | null; mine: boolean }) {
  const player = useAudioPlayer(uri ? { uri } : null);
  const status = useAudioPlayerStatus(player);
  useEffect(() => { if (status.didJustFinish) { player.pause(); void player.seekTo(0); } }, [status.didJustFinish, player]);
  const progress = status.duration ? Math.min(1, status.currentTime / status.duration) : 0;
  return <View style={styles.voice}>
    <Pressable disabled={!uri} hitSlop={8} onPress={() => { if (status.playing) player.pause(); else { void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }); player.play(); } }}>
      {!uri || (status.isBuffering && !status.playing) ? <ActivityIndicator size="small" color={FG} /> : <Feather name={status.playing ? 'pause' : 'play'} size={22} color={FG} />}
    </Pressable>
    <View style={styles.track}><View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: mine ? '#9FE8D6' : PINK }]} /></View>
    <Text allowFontScaling={false} style={styles.voiceTime}>{mmss(status.playing || status.currentTime ? status.currentTime : status.duration || 0)}</Text>
  </View>;
}

/** WhatsApp-style recording bar. */
export function VoiceRecorder({ onDone, onCancel }: { onDone: (uri: string, seconds: number) => void; onCancel: () => void }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void (async () => {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setError('Allow the microphone to record voice notes.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (alive) recorder.record();
    })().catch(() => setError('Could not start recording.'));
    return () => { alive = false; recorder.stop().catch(() => undefined); };
  }, [recorder]);
  const finish = async (send: boolean) => {
    const secs = state.durationMillis / 1000;
    await recorder.stop().catch(() => undefined);
    void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (send && recorder.uri && secs >= 0.8) onDone(recorder.uri, secs); else onCancel();
  };
  return <View style={styles.recBar}>
    <Pressable hitSlop={10} onPress={() => void finish(false)} accessibilityLabel="Cancel voice note"><Feather name="trash-2" size={22} color={MUTED} /></Pressable>
    <View style={styles.recDot} />
    <Text allowFontScaling={false} style={styles.recText}>{error || mmss(state.durationMillis / 1000)}</Text>
    <Text allowFontScaling={false} style={styles.recHint}>{error ? '' : 'Recording…'}</Text>
    <Pressable style={styles.recSend} onPress={() => void finish(true)} accessibilityLabel="Send voice note"><Feather name="send" size={20} color="#fff" /></Pressable>
  </View>;
}

const EMOJI = ['😂','🤣','😍','🥰','😘','😊','😁','😎','🤩','🥳','😅','😢','😭','😡','🤔','🙄','😴','🤗','🙏','👏','🙌','👍','👎','👌','✌️','🤝','💪','🔥','❤️','💔','💯','✨','🎉','🎶','⚽','🇺🇬','😇','🤭','😜','🤪','😏','😬','🤯','😱','🥺','😤','🤤','👀','💃','🕺','🌍','☀️','🌧️','🍌','🍗','☕','🎁','💰','📍','✅'];
export function EmojiPanel({ onPick }: { onPick: (e: string) => void }) {
  return <ScrollView style={styles.emojiPanel} contentContainerStyle={styles.emojiGrid} keyboardShouldPersistTaps="handled">
    {EMOJI.map((e) => <Pressable key={e} onPress={() => onPick(e)} style={styles.emojiCell}><Text allowFontScaling={false} style={styles.emoji}>{e}</Text></Pressable>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  voice: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200, paddingVertical: 6, paddingHorizontal: 2 },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  fill: { height: 4 },
  voiceTime: { color: 'rgba(255,255,255,0.75)', fontSize: 12, minWidth: 34 },
  recBar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PINK },
  recText: { color: FG, fontSize: 16, fontWeight: '700' },
  recHint: { flex: 1, color: MUTED, fontSize: 13 },
  recSend: { width: 46, height: 46, borderRadius: 23, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  emojiPanel: { maxHeight: 220, backgroundColor: '#1C282E' },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
  emojiCell: { width: '12.5%', alignItems: 'center', paddingVertical: 7 },
  emoji: { fontSize: 26 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 230, padding: 8, borderRadius: 9, backgroundColor: 'rgba(0,0,0,0.2)' },
  pin: { width: 42, height: 42, borderRadius: 21, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  locTitle: { color: FG, fontSize: 14, fontWeight: '700' },
  locSub: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
});
