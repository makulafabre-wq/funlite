import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { BottomNav } from '../../components/BottomNav';
import { avatarUrl } from '../../lib/avatar';

const PINK = '#fe2c55';

type Profile = { id: string; username: string; display_name: string | null; avatar_url: string | null; bio: string | null; followers_count: number; following_count: number; likes_count: number };

export default function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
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

  const load = async () => {
    if (!supabase || !id) return;
    setLoading(true);
    const [{ data: session }, { data: p }, { data: vids }, { data: listings }] = await Promise.all([
      supabase.auth.getSession(),
      supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
      supabase.from('videos').select('id,bunny_video_id,views_count').eq('user_id', id).order('created_at', { ascending: false }),
      supabase.from('market_listings').select('id,title,price,currency').eq('seller_id', id).order('created_at', { ascending: false }),
    ]);
    setMe(session.session?.user.id ?? '');
    setProfile(p as Profile | null);
    setAvatar(await avatarUrl(supabase, (p as Profile | null)?.avatar_url));
    setVideos((vids ?? []) as typeof videos);
    setMarket((listings ?? []) as typeof market);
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

  return <SafeAreaView style={styles.page} edges={['top','bottom']}>
    <View style={styles.header}><Pressable onPress={() => router.back()}><Text style={styles.back}>‹</Text></Pressable><Text style={styles.headerTitle}>Profile</Text><Pressable onPress={() => void load()}><Text style={styles.headerAction}>↻</Text></Pressable></View>
    {loading ? <ActivityIndicator color={PINK} style={{ flex: 1 }} /> : !profile ? <View style={styles.empty}><Text style={styles.emptyText}>Profile not found</Text></View> : <>
      <View style={styles.cover}><Text style={styles.coverText}>Funtok</Text></View>
      <View style={styles.identity}>
        <View style={styles.avatar}>{avatar ? <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} /> : <Text style={styles.avatarText}>{(profile.display_name || profile.username).slice(0, 1).toUpperCase()}</Text>}</View>
        <View style={styles.actions}>{me === id ? <Pressable onPress={() => { setDisplayName(profile.display_name || profile.username); setBio(profile.bio || ''); setEditing(true); }} style={styles.secondaryButton}><Text style={styles.secondaryText}>Edit Profile</Text></Pressable> : <><Pressable onPress={() => void toggleFollow()} style={[styles.primaryButton, following && styles.secondaryButton]}><Text style={following ? styles.secondaryText : styles.primaryText}>{following ? 'Following' : 'Follow'}</Text></Pressable><Pressable onPress={() => router.push({ pathname: '/chat', params: { user: id } })} style={styles.messageButton}><Text style={styles.secondaryText}>Chat</Text></Pressable></>}</View>
      </View>
      <View style={styles.details}><Text style={styles.name}>{profile.display_name || profile.username}</Text><Text style={styles.username}>@{profile.username}</Text>{!!profile.bio && <Text style={styles.bio}>{profile.bio}</Text>}<Text style={styles.active}>● Active on Funtok</Text></View>
      <View style={styles.stats}><View style={styles.stat}><Text style={styles.statNumber}>{profile.following_count ?? 0}</Text><Text style={styles.statLabel}>Following</Text></View><View style={styles.stat}><Text style={styles.statNumber}>{profile.followers_count ?? 0}</Text><Text style={styles.statLabel}>Followers</Text></View><View style={styles.stat}><Text style={styles.statNumber}>{profile.likes_count ?? 0}</Text><Text style={styles.statLabel}>Likes</Text></View></View>
      <View style={styles.tabs}><Pressable onPress={() => setTab('videos')} style={[styles.tab, tab === 'videos' && styles.tabActive]}><Text style={[styles.tabText, tab === 'videos' && styles.tabTextActive]}>Videos ({videos.length})</Text></Pressable><Pressable onPress={() => setTab('market')} style={[styles.tab, tab === 'market' && styles.tabActive]}><Text style={[styles.tabText, tab === 'market' && styles.tabTextActive]}>Market ({market.length})</Text></Pressable></View>
      {tab === 'videos' ? <FlatList data={videos} numColumns={3} keyExtractor={(v) => v.id} contentContainerStyle={{ paddingTop: 2 }} renderItem={({ item }) => <View style={styles.videoTile}><Image source={{ uri: `https://vz-e91c29a7-705.b-cdn.net/${item.bunny_video_id}/thumbnail.jpg` }} style={StyleSheet.absoluteFill} /><Text style={styles.views}>▶ {item.views_count ?? 0}</Text></View>} ListEmptyComponent={<Text style={styles.emptyGrid}>No videos yet</Text>} /> : <FlatList data={market} keyExtractor={(m) => m.id} renderItem={({ item }) => <View style={styles.listing}><Text style={styles.listingTitle}>{item.title}</Text><Text style={styles.listingPrice}>{item.currency || 'UGX'} {Number(item.price).toLocaleString()}</Text></View>} ListEmptyComponent={<Text style={styles.emptyGrid}>No listings yet</Text>} />}
    </>}
    <BottomNav active="profile" userId={me || undefined} />
    <Modal visible={editing} transparent animationType="slide" onRequestClose={() => setEditing(false)}><View style={styles.editBackdrop}><View style={styles.editCard}><Text style={styles.editTitle}>Edit Profile</Text><Pressable onPress={() => void pickPhoto()} style={styles.photoButton}><Text style={styles.photoText}>{photo ? 'Photo selected' : 'Choose profile picture'}</Text></Pressable><TextInput value={displayName} onChangeText={setDisplayName} placeholder="Display name" placeholderTextColor="#888" style={styles.input} /><TextInput value={bio} onChangeText={setBio} placeholder="Bio" placeholderTextColor="#888" style={[styles.input, styles.bioInput]} multiline maxLength={160} /><View style={styles.editActions}><Pressable onPress={() => setEditing(false)} style={styles.cancelButton}><Text style={styles.secondaryText}>Cancel</Text></Pressable><Pressable onPress={() => void save()} disabled={saving} style={styles.primaryButton}><Text style={styles.primaryText}>{saving ? 'Saving...' : 'Save'}</Text></Pressable></View></View></View></Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#080808' }, header: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#333' }, back: { color: '#fff', fontSize: 34, width: 30 }, headerTitle: { color: '#fff', fontSize: 17, fontWeight: '800' }, headerAction: { color: '#fff', fontSize: 20 }, empty: { flex: 1, alignItems: 'center', justifyContent: 'center' }, emptyText: { color: '#fff' },
  cover: { height: 150, backgroundColor: '#351a55', alignItems: 'center', justifyContent: 'center' }, coverText: { color: '#bd82ff', fontSize: 26, fontWeight: '900', letterSpacing: 5 },
  identity: { marginTop: -42, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }, avatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#3a3a3a', borderWidth: 4, borderColor: '#080808', alignItems: 'center', justifyContent: 'center' }, avatarText: { color: '#fff', fontSize: 34, fontWeight: '900' },
  actions: { flexDirection: 'row', gap: 8, marginBottom: 8 }, primaryButton: { backgroundColor: PINK, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 9 }, primaryText: { color: '#fff', fontWeight: '800' }, secondaryButton: { backgroundColor: '#292929', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 9 }, secondaryText: { color: '#fff', fontWeight: '800' }, messageButton: { backgroundColor: '#292929', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9 },
  details: { paddingHorizontal: 16, paddingTop: 10 }, name: { color: '#fff', fontSize: 20, fontWeight: '900' }, username: { color: '#999', fontSize: 13, marginTop: 2 }, bio: { color: '#ddd', marginTop: 8 }, active: { color: '#5bd99d', fontSize: 12, marginTop: 8 },
  stats: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#333', marginTop: 14, paddingVertical: 10 }, stat: { flex: 1, alignItems: 'center' }, statNumber: { color: '#fff', fontWeight: '900' }, statLabel: { color: '#999', fontSize: 11, marginTop: 3 },
  tabs: { height: 48, flexDirection: 'row' }, tab: { flex: 1, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' }, tabActive: { borderBottomColor: PINK }, tabText: { color: '#999', fontWeight: '700' }, tabTextActive: { color: PINK },
  videoTile: { width: '33.33%', aspectRatio: 9 / 16, backgroundColor: '#222', borderWidth: 1, borderColor: '#080808' }, views: { position: 'absolute', bottom: 6, left: 6, color: '#fff', fontSize: 11, fontWeight: '800' }, emptyGrid: { color: '#999', textAlign: 'center', paddingTop: 30 }, listing: { marginHorizontal: 12, marginTop: 8, borderRadius: 12, backgroundColor: '#1d1d1d', padding: 14 }, listingTitle: { color: '#fff', fontWeight: '800' }, listingPrice: { color: PINK, marginTop: 5, fontWeight: '800' },
  editBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.7)', justifyContent: 'center', padding: 20 }, editCard: { backgroundColor: '#1b1b1b', borderRadius: 18, padding: 18 }, editTitle: { color: '#fff', fontSize: 18, fontWeight: '900', marginBottom: 12 }, photoButton: { backgroundColor: '#292929', borderRadius: 10, padding: 12, alignItems: 'center', marginBottom: 10 }, photoText: { color: '#fff' }, input: { color: '#fff', backgroundColor: '#292929', borderRadius: 10, paddingHorizontal: 12, marginTop: 8, minHeight: 44 }, bioInput: { minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }, editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 }, cancelButton: { backgroundColor: '#292929', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 9 },
});
