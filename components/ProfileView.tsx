import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text, TextInput } from './AppText';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { avatarUrl } from '../lib/avatar';
import { readCache, writeCache } from '../lib/offline';
import { Feather } from '@expo/vector-icons';
import { useUnreadActivity } from '../lib/notifications';
import { PhotoViewer } from './PhotoViewer';
import { getSessionSafe } from '../lib/session';
import { coverUrl } from '../lib/videoSource';

const PINK = '#FB2C5F';

type Profile = { id: string; username: string; display_name: string | null; avatar_url: string | null; bio: string | null; followers_count: number; following_count: number; likes_count: number };

/** A Funtok profile. `asTab` shows it as the Profile tab (no back arrow). */
export function ProfileView({ id, asTab = false }: { id: string; asTab?: boolean }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [videos, setVideos] = useState<Array<{ id: string; bunny_video_id: string; views_count: number }>>([]);
  const [market, setMarket] = useState<Array<{ id: string; title: string; price: number; currency: string }>>([]);
  const [tab, setTab] = useState<'videos' | 'market'>('videos');
  const [me, setMe] = useState('');
  const [following, setFollowing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [avatar, setAvatar] = useState<string | null>(null);
  const unread = useUnreadActivity();
  const [viewAvatar, setViewAvatar] = useState(false);

  const load = async () => {
    if (!supabase || !id) return;
    type Saved = { profile: Profile; avatar: string | null; videos: typeof videos; market: typeof market };
    const saved = await readCache<Saved>(`profile:${id}`);
    if (saved) { setProfile(saved.profile); setAvatar(saved.avatar); setVideos(saved.videos); setMarket(saved.market); setLoading(false); }
    else setLoading(true);
    const [{ data: session }, { data: p }, { data: vids }, { data: listings }] = await Promise.all([
      getSessionSafe(),
      supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
      supabase.from('videos').select('id,bunny_video_id,views_count').eq('user_id', id).order('created_at', { ascending: false }),
      supabase.from('market_listings').select('id,title,price,currency').eq('seller_id', id).order('created_at', { ascending: false }),
    ]);
    setMe(session.session?.user.id ?? '');
    if (!p) { setLoading(false); return; } // offline or missing: keep what's saved
    setProfile(p as Profile | null);
    setAvatar(await avatarUrl(supabase, (p as Profile | null)?.avatar_url));
    setVideos((vids ?? []) as typeof videos);
    setMarket((listings ?? []) as typeof market);
    writeCache(`profile:${id}`, { profile: p, avatar: await avatarUrl(supabase, (p as Profile).avatar_url).catch(() => null), videos: (vids ?? []).slice(0, 30), market: (listings ?? []).slice(0, 30) });
    if (session.session?.user.id) {
      const { data } = await supabase.from('follows').select('following_id').eq('follower_id', session.session.user.id).eq('following_id', id).maybeSingle();
      setFollowing(Boolean(data));
    }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [id]);

  const toggleFollow = async () => {
    if (!supabase || !me) { router.push('/auth'); return; }
    const next = !following;
    setFollowing(next);
    const result = next
      ? await supabase.from('follows').insert({ follower_id: me, following_id: id })
      : await supabase.from('follows').delete().eq('follower_id', me).eq('following_id', id);
    if (result.error) setFollowing(!next);
  };

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
    if (!result.canceled) setPhoto(result.assets[0]);
  };

  const save = async () => {
    if (!supabase || !me) return;
    setSaving(true);
    let avatarUrl: string | null = null;
    try {
      if (photo) {
        const response = await fetch(photo.uri);
        const buffer = await response.arrayBuffer();
        const path = `${me}/${Date.now()}.${photo.mimeType?.split('/')[1] || 'jpg'}`;
        const { error } = await supabase.storage.from('avatars').upload(path, buffer, { contentType: photo.mimeType || 'image/jpeg', upsert: true });
        if (error) throw error;
        avatarUrl = path;
      }
      const { error } = await supabase.from('profiles').update({
        display_name: displayName.trim().slice(0, 50) || null,
        bio: bio.trim().slice(0, 160) || null,
        chat_display_name: displayName.trim().slice(0, 50) || null,
        chat_bio: bio.trim().slice(0, 160) || null,
        ...(avatarUrl ? { avatar_url: avatarUrl } : {}),
        ...(avatarUrl ? { chat_avatar_url: avatarUrl } : {}),
      }).eq('id', me);
      if (error) throw error;
      setEditing(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  return <SafeAreaView style={styles.page} edges={asTab ? ['top'] : ['top', 'bottom']}>
    <View style={styles.header}>{asTab ? <View style={{ width: 30 }} /> : <Pressable onPress={() => router.back()} hitSlop={10}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable>}<Text allowFontScaling={false} style={styles.headerTitle}>Profile</Text><View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>{asTab && me === id && <Pressable hitSlop={10} accessibilityLabel="Activity" onPress={() => router.push('/activity')}><Feather name="bell" size={21} color="#F8F8F8" />{unread > 0 && <View style={styles.bellDot}><Text allowFontScaling={false} style={styles.bellDotText}>{unread > 99 ? '99+' : unread}</Text></View>}</Pressable>}{asTab && me === id && <Pressable hitSlop={10} accessibilityLabel="Sign out" onPress={() => Alert.alert('Sign out?', 'You can sign back in any time.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => { void supabase?.auth.signOut(); } }])}><Text allowFontScaling={false} style={styles.signOut}>Sign out</Text></Pressable>}<Pressable hitSlop={10} onPress={() => void load()}><Text allowFontScaling={false} style={styles.headerAction}>↻</Text></Pressable></View></View>
    {loading ? <ActivityIndicator color={PINK} style={{ flex: 1 }} /> : !profile ? <View style={styles.empty}><Text allowFontScaling={false} style={styles.emptyText}>Profile not found</Text></View> : <>
      <View style={styles.hero}>
        <LinearGradient colors={['#FB2C5F', '#A37AFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ring}>
          <Pressable style={styles.avatar} disabled={!avatar} onPress={() => setViewAvatar(true)} accessibilityLabel="View profile photo">{avatar ? <Image source={{ uri: avatar }} style={styles.avatarImage} /> : <Text allowFontScaling={false} style={styles.avatarText}>{(profile.display_name || profile.username).slice(0, 1).toUpperCase()}</Text>}</Pressable>
        </LinearGradient>
        <View style={styles.detailsCenter}><Text allowFontScaling={false} style={styles.name}>{profile.display_name || profile.username}</Text><Text allowFontScaling={false} style={styles.username}>@{profile.username}</Text>{!!profile.bio && <Text allowFontScaling={false} style={[styles.bio, { textAlign: 'center' }]}>{profile.bio}</Text>}<Text allowFontScaling={false} style={styles.active}>● Active on Funtok</Text></View>
        <View style={[styles.stats, styles.statsWide]}><View style={styles.stat}><Text allowFontScaling={false} style={styles.statNumber}>{profile.following_count ?? 0}</Text><Text allowFontScaling={false} style={styles.statLabel}>Following</Text></View><View style={styles.stat}><Text allowFontScaling={false} style={styles.statNumber}>{profile.followers_count ?? 0}</Text><Text allowFontScaling={false} style={styles.statLabel}>Followers</Text></View><View style={styles.stat}><Text allowFontScaling={false} style={styles.statNumber}>{profile.likes_count ?? 0}</Text><Text allowFontScaling={false} style={styles.statLabel}>Big ups</Text></View></View>
        <View style={[styles.actions, { marginBottom: 14 }]}>{me === id ? <Pressable onPress={() => { setDisplayName(profile.display_name || profile.username); setBio(profile.bio || ''); setEditing(true); }} style={styles.secondaryButton}><Text allowFontScaling={false} style={styles.secondaryText}>Edit Profile</Text></Pressable> : <><Pressable onPress={() => void toggleFollow()} style={[styles.primaryButton, following && styles.secondaryButton]}><Text allowFontScaling={false} style={following ? styles.secondaryText : styles.primaryText}>{following ? 'Following' : 'Follow'}</Text></Pressable><Pressable onPress={() => router.navigate({ pathname: '/chat', params: { user: id } })} style={styles.messageButton}><Text allowFontScaling={false} style={styles.secondaryText}>Chat</Text></Pressable></>}</View>
      </View>
      <View style={styles.tabs}><Pressable onPress={() => setTab('videos')} style={[styles.tab, tab === 'videos' && styles.tabActive]}><Text allowFontScaling={false} style={[styles.tabText, tab === 'videos' && styles.tabTextActive]}>Videos ({videos.length})</Text></Pressable><Pressable onPress={() => setTab('market')} style={[styles.tab, tab === 'market' && styles.tabActive]}><Text allowFontScaling={false} style={[styles.tabText, tab === 'market' && styles.tabTextActive]}>Market ({market.length})</Text></Pressable></View>
      {tab === 'videos' ? <FlatList data={videos} numColumns={3} keyExtractor={(v) => v.id} contentContainerStyle={{ paddingTop: 2 }} renderItem={({ item }) => <Pressable style={styles.videoTile} onPress={() => router.push({ pathname: '/video/[id]', params: { id: item.bunny_video_id, user: id } })}><Image source={{ uri: coverUrl(item.bunny_video_id, 360) }} style={StyleSheet.absoluteFill} /><Text allowFontScaling={false} style={styles.views}>▶ {item.views_count ?? 0} views</Text></Pressable>} ListEmptyComponent={<Text allowFontScaling={false} style={styles.emptyGrid}>No videos yet</Text>} /> : <FlatList data={market} keyExtractor={(m) => m.id} renderItem={({ item }) => <View style={styles.listing}><Text allowFontScaling={false} style={styles.listingTitle}>{item.title}</Text><Text allowFontScaling={false} style={styles.listingPrice}>{item.currency || 'UGX'} {Number(item.price).toLocaleString()}</Text></View>} ListEmptyComponent={<Text allowFontScaling={false} style={styles.emptyGrid}>No listings yet</Text>} />}
    </>}
    {viewAvatar && <PhotoViewer uri={avatar} title={profile?.display_name || profile?.username} onClose={() => setViewAvatar(false)} />}
    <Modal visible={editing} transparent animationType="slide" onRequestClose={() => setEditing(false)}><View style={styles.editBackdrop}><View style={styles.editCard}><Text allowFontScaling={false} style={styles.editTitle}>Edit Profile</Text><Pressable onPress={() => void pickPhoto()} style={styles.photoButton}><Text allowFontScaling={false} style={styles.photoText}>{photo ? 'Photo selected' : 'Choose profile picture'}</Text></Pressable><TextInput allowFontScaling={false} value={displayName} onChangeText={setDisplayName} placeholder="Display name" placeholderTextColor="#97989F" style={styles.input} /><TextInput allowFontScaling={false} value={bio} onChangeText={setBio} placeholder="Bio" placeholderTextColor="#97989F" style={[styles.input, styles.bioInput]} multiline maxLength={160} /><View style={styles.editActions}><Pressable onPress={() => setEditing(false)} style={styles.cancelButton}><Text allowFontScaling={false} style={styles.secondaryText}>Cancel</Text></Pressable><Pressable onPress={() => void save()} disabled={saving} style={styles.primaryButton}><Text allowFontScaling={false} style={styles.primaryText}>{saving ? 'Saving...' : 'Save'}</Text></Pressable></View></View></View></Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  bellDot: { position: 'absolute', top: -6, right: -8, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 4, backgroundColor: PINK, alignItems: 'center', justifyContent: 'center' },
  bellDotText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  page: { flex: 1, backgroundColor: '#000000' }, header: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)' }, back: { color: '#fff', fontSize: 34, width: 30 }, headerTitle: { color: '#fff', fontSize: 17, fontWeight: '800' }, headerAction: { color: '#fff', fontSize: 20 }, signOut: { color: '#97989F', fontSize: 13, fontWeight: '700' }, empty: { flex: 1, alignItems: 'center', justifyContent: 'center' }, emptyText: { color: '#fff' },
  cover: { height: 150, backgroundColor: '#351a55', alignItems: 'center', justifyContent: 'center' }, coverText: { fontFamily: 'display', color: '#bd82ff', fontSize: 26, fontWeight: '900', letterSpacing: 5 },
  identity: { marginTop: -42, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }, avatar: { width: 108, height: 108, borderRadius: 54, overflow: 'hidden', backgroundColor: '#1A1B1E', borderWidth: 3, borderColor: '#000000', alignItems: 'center', justifyContent: 'center' }, avatarImage: { width: '100%', height: '100%', borderRadius: 54 }, ring: { width: 114, height: 114, borderRadius: 57, alignItems: 'center', justifyContent: 'center' }, hero: { alignItems: 'center', paddingTop: 22, paddingHorizontal: 16, gap: 12 }, detailsCenter: { alignItems: 'center', gap: 3 }, statsWide: { alignSelf: 'stretch', marginTop: 4 }, avatarText: { color: '#fff', fontSize: 34, fontWeight: '900' },
  actions: { flexDirection: 'row', gap: 8, marginBottom: 8 }, primaryButton: { backgroundColor: PINK, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 9 }, primaryText: { color: '#fff', fontWeight: '800' }, secondaryButton: { backgroundColor: '#1A1B1E', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 9 }, secondaryText: { color: '#fff', fontWeight: '800' }, messageButton: { backgroundColor: '#1A1B1E', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 },
  details: { paddingHorizontal: 16, paddingTop: 10 }, name: { color: '#fff', fontSize: 20, fontWeight: '900' }, username: { color: '#97989F', fontSize: 13, marginTop: 2 }, bio: { color: '#ddd', marginTop: 8 }, active: { color: '#5bd99d', fontSize: 12, marginTop: 8 },
  stats: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)', marginTop: 14, paddingVertical: 10 }, stat: { flex: 1, alignItems: 'center' }, statNumber: { color: '#fff', fontWeight: '900' }, statLabel: { color: '#97989F', fontSize: 11, marginTop: 3 },
  tabs: { height: 48, flexDirection: 'row' }, tab: { flex: 1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' }, tabActive: { borderBottomColor: PINK }, tabText: { color: '#97989F', fontWeight: '700' }, tabTextActive: { color: PINK },
  videoTile: { width: '33.33%', aspectRatio: 9 / 16, backgroundColor: '#222', borderWidth: 1, borderColor: '#000000' }, views: { position: 'absolute', bottom: 6, left: 6, color: '#fff', fontSize: 11, fontWeight: '800' }, emptyGrid: { color: '#97989F', textAlign: 'center', paddingTop: 30 }, listing: { marginHorizontal: 12, marginTop: 8, borderRadius: 12, backgroundColor: '#1d1d1d', padding: 14 }, listingTitle: { color: '#fff', fontWeight: '800' }, listingPrice: { color: PINK, marginTop: 5, fontWeight: '800' },
  editBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.7)', justifyContent: 'center', padding: 20 }, editCard: { backgroundColor: '#151618', borderRadius: 18, padding: 18 }, editTitle: { color: '#fff', fontSize: 18, fontWeight: '900', marginBottom: 12 }, photoButton: { backgroundColor: '#1A1B1E', borderRadius: 10, padding: 12, alignItems: 'center', marginBottom: 10 }, photoText: { color: '#fff' }, input: { color: '#fff', backgroundColor: '#1A1B1E', borderRadius: 10, paddingHorizontal: 12, marginTop: 8, minHeight: 44 }, bioInput: { minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }, editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 }, cancelButton: { backgroundColor: '#1A1B1E', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 9 },
});
