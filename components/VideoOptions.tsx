import { Alert, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import type { VideoPlayer } from 'expo-video';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './AppText';
import { openSound, videoLink } from './VideoPost';
import type { FeedVideo } from '../lib/feed';
import type { useVideoActions } from '../lib/videoActions';
import { saveVideoToPhone, toast } from '../lib/download';
import { notInterested } from '../lib/taste';
import { coverUrl, isImageKit } from '../lib/videoSource';

type Icon = keyof typeof Feather.glyphMap;
const SPEEDS = [0.5, 1, 1.5, 2];

/** Long-press menu: quick buttons, playback speed and more. */
export function VideoOptions({ item, userId, a, visible, onClose, onHide, player, onClean }: {
  item: FeedVideo; userId?: string; a: ReturnType<typeof useVideoActions>; visible: boolean; onClose: () => void;
  onHide?: () => void; player?: VideoPlayer | null; onClean?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [speed, setSpeed] = useState(1);
  const mine = !!userId && userId === item.user_id;
  const run = (f: () => void) => () => { onClose(); setTimeout(f, 60); };
  const quick: [string, Icon, () => void][] = [
    ...(isImageKit(item.bunny_video_id) ? [['Save', 'download', () => void saveVideoToPhone(item)] as [string, Icon, () => void]] : []),
    ['Pass', 'send', a.sendInChat],
    ['Copy link', 'link', () => { void Clipboard.setStringAsync(videoLink(item)).then(() => toast('Link copied')); }],
    ['Share', 'share-2', () => void a.shareOutside()],
  ];
  const rows: [string, Icon, () => void, boolean?][] = [
    [a.saved ? 'Remove from Kept' : 'Keep in Streamy', 'bookmark', () => void a.toggleSave()],
    ...(onClean ? [['Hide buttons (clear view)', 'eye', onClean] as [string, Icon, () => void]] : []),
    ['Open this sound', 'music', () => openSound(item)],
    ['View creator', 'user', a.openProfile],
    ...(!mine ? [['Not interested', 'eye-off', () => { void notInterested(item); onHide?.(); toast('You’ll see fewer videos like this'); }] as [string, Icon, () => void]] : []),
    ...(mine ? [['Delete video', 'trash-2', () => Alert.alert('Delete this video?', 'It will be removed from Streamy for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void a.deleteVideo().then((ok) => { if (ok) { onHide?.(); toast('Video deleted'); } else toast('Couldn’t delete. Try again.'); }); } },
    ]), true] as [string, Icon, () => void, boolean]] : []),
  ];
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <Pressable style={s.backdrop} onPress={onClose}>
      <Pressable style={[s.card, { paddingBottom: 12 + insets.bottom }]} onPress={() => undefined}>
        <View style={s.handle} />
        <View style={s.head}>
          <Image source={{ uri: coverUrl(item.bunny_video_id, 120) }} style={s.thumb} />
          <View style={{ flex: 1 }}>
            <Text allowFontScaling={false} style={s.user}>@{item.profiles?.username ?? 'streamy'}</Text>
            {!!item.caption && <Text allowFontScaling={false} numberOfLines={1} style={s.cap}>{item.caption}</Text>}
          </View>
        </View>
        <View style={s.quick}>
          {quick.map(([l, i, f]) => <Pressable key={l} onPress={run(f)} style={s.q} accessibilityLabel={l}>
            <View style={[s.qIcon, l === 'Save' && s.qMain]}><Feather name={i} size={21} color="#fff" /></View>
            <Text allowFontScaling={false} style={s.qText}>{l}</Text>
          </Pressable>)}
        </View>
        {!!player && <View style={s.speedRow}>
          <Feather name="fast-forward" size={18} color="#97989F" />
          <Text allowFontScaling={false} style={s.speedLabel}>Speed</Text>
          {SPEEDS.map((v) => <Pressable key={v} onPress={() => { try { player.playbackRate = v; } catch { /* closed */ } setSpeed(v); }} style={[s.chip, speed === v && s.chipOn]}>
            <Text allowFontScaling={false} style={[s.chipText, speed === v && { color: '#fff' }]}>{v}x</Text>
          </Pressable>)}
        </View>}
        {rows.map(([l, i, f, danger]) => <Pressable key={l} style={s.row} android_ripple={{ color: 'rgba(255,255,255,0.06)' }} onPress={run(f)}>
          <Feather name={i} size={20} color={danger ? '#FF5C7A' : '#F8F8F8'} />
          <Text allowFontScaling={false} style={[s.label, danger && { color: '#FF5C7A' }]}>{l}</Text>
        </Pressable>)}
      </Pressable>
    </Pressable>
  </Modal>;
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#141518', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: '#3A3B40', marginBottom: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 14 },
  thumb: { width: 40, height: 56, borderRadius: 8, backgroundColor: '#222' },
  user: { color: '#fff', fontWeight: '800', fontSize: 15 },
  cap: { color: '#97989F', fontSize: 13, marginTop: 2 },
  quick: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)' },
  q: { alignItems: 'center', gap: 7, width: 72 },
  qIcon: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#25262B', alignItems: 'center', justifyContent: 'center' },
  qMain: { backgroundColor: '#FB2C5F' },
  qText: { color: '#E8E8EA', fontSize: 12, fontWeight: '600' },
  speedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 12 },
  speedLabel: { color: '#F8F8F8', fontSize: 15, fontWeight: '600', flex: 1, marginLeft: 8 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, backgroundColor: '#25262B' },
  chipOn: { backgroundColor: '#FB2C5F' },
  chipText: { color: '#97989F', fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 22, paddingVertical: 13 },
  label: { color: '#F8F8F8', fontSize: 15, fontWeight: '600' },
});
