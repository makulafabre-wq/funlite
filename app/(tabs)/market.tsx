import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { useSession } from '../../lib/session';
import { readCache, writeCache } from '../../lib/offline';

const PINK = '#FB2C5F';
const CATEGORIES = ['All', 'Phones', 'Fashion', 'Electronics', 'Food', 'Beauty', 'Home', 'Vehicles', 'Services', 'Other'];
type Listing = { id: string; seller_id: string; title: string; description: string; price: number; currency: string; category: string; condition: string; location: string; phone: string | null; image_paths: string[]; delivery: boolean; is_sold: boolean; seller?: { username: string } | null };

export default function MarketScreen() {
  const { userId: sessionUser } = useSession();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [me, setMe] = useState('');
  const [open, setOpen] = useState<Listing | null>(null);
  const [selling, setSelling] = useState(false);
  const [images, setImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [form, setForm] = useState({ title: '', description: '', price: '', currency: 'UGX', category: 'Other', condition: 'New', location: 'Kampala', phone: '', delivery: false });
  const [busy, setBusy] = useState('');

  const load = async () => {
    if (!supabase) { setLoading(false); return; }
    const saved = await readCache<Listing[]>('market');
    if (saved?.length) { setListings(saved); setLoading(false); } else setLoading(true);
    const [sessionResult, listingsResult] = await Promise.all([
      supabase.auth.getSession(),
      supabase.from('market_listings').select('*, seller:profiles(username)').order('created_at', { ascending: false }).limit(100),
    ]);
    setMe(sessionResult.data.session?.user.id ?? '');
    if (!listingsResult.error) {
      const fresh = (listingsResult.data ?? []) as unknown as Listing[];
      setListings(fresh);
      writeCache('market', fresh.slice(0, 60));
    }
    setLoading(false);
  };
  useEffect(() => { void load(); }, [sessionUser]);

  const pickImages = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 6, quality: 0.8 });
    if (!result.canceled) setImages(result.assets);
  };

  const post = async () => {
    if (!supabase || !me) { router.push('/auth'); return; }
    const price = Number(form.price);
    if (form.title.trim().length < 2 || !form.price || price < 0) return;
    if (!images.length) return;
    setBusy('Uploading photos...');
    try {
      const paths: string[] = [];
      for (const image of images) {
        const response = await fetch(image.uri);
        const buffer = await response.arrayBuffer();
        const path = `${me}/${Date.now()}_${paths.length}.${image.mimeType?.split('/')[1] || 'jpg'}`;
        const { error } = await supabase.storage.from('market-media').upload(path, buffer, { contentType: image.mimeType || 'image/jpeg' });
        if (error) throw error;
        paths.push(path);
      }
      setBusy('Posting...');
      const { error } = await supabase.from('market_listings').insert({
        seller_id: me, title: form.title.trim(), description: form.description.trim(), price, currency: form.currency,
        category: form.category, condition: form.condition, location: form.location.trim() || 'Kampala',
        phone: form.phone.trim() || null, delivery: form.delivery, image_paths: paths,
      });
      if (error) throw error;
      setSelling(false); setImages([]); setForm({ title: '', description: '', price: '', currency: 'UGX', category: 'Other', condition: 'New', location: 'Kampala', phone: '', delivery: false });
      await load();
    } catch (error) {
      Alert.alert('Could not post listing', error instanceof Error ? error.message : 'Please try again.');
      setBusy('');
    }
  };

  const signedUrl = async (path: string) => {
    if (!supabase) return '';
    const { data } = await supabase.storage.from('market-media').createSignedUrl(path, 86400);
    return data?.signedUrl ?? '';
  };
  const [detailImage, setDetailImage] = useState('');
  useEffect(() => { if (open?.image_paths?.[0]) void signedUrl(open.image_paths[0]).then(setDetailImage); else setDetailImage(''); }, [open]);

  const updateListing = async (patch: { is_sold?: boolean } | null) => {
    if (!supabase || !open) return;
    const result = patch ? await supabase.from('market_listings').update(patch).eq('id', open.id) : await supabase.from('market_listings').delete().eq('id', open.id);
    if (!result.error) { setOpen(null); await load(); }
  };

  const filtered = listings.filter((item) => (category === 'All' || item.category === category) && `${item.title} ${item.description} ${item.location}`.toLowerCase().includes(search.toLowerCase()));

  const renderCard = ({ item }: { item: Listing }) => <MarketCard item={item} onPress={() => setOpen(item)} />;
  return <SafeAreaView style={styles.page} edges={['top']}>
    <View style={styles.header}><View style={styles.headerRow}><View style={styles.marketTitle}><MaterialCommunityIcons name="storefront-outline" size={24} color={PINK} /><Text allowFontScaling={false} style={styles.title}>Market</Text></View>{me ? <Pressable onPress={() => setSelling(true)} style={styles.sellButton}><Text allowFontScaling={false} style={styles.sellText}>＋ Sell</Text></Pressable> : <Pressable onPress={() => router.push('/auth')}><Text allowFontScaling={false} style={styles.signIn}>Sign in to sell</Text></Pressable>}</View><TextInput allowFontScaling={false} value={search} onChangeText={setSearch} placeholder="Search products..." placeholderTextColor="#97989F" style={styles.search} /><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>{CATEGORIES.map((c) => <Pressable key={c} onPress={() => setCategory(c)} style={[styles.category, category === c && styles.categoryActive]}><Text allowFontScaling={false} style={[styles.categoryText, category === c && styles.categoryTextActive]}>{c}</Text></Pressable>)}</ScrollView></View>
    {loading ? <ActivityIndicator color={PINK} style={{ flex: 1 }} /> : <FlatList data={filtered} renderItem={renderCard} keyExtractor={(item) => item.id} numColumns={2} columnWrapperStyle={{ gap: 8 }} contentContainerStyle={{ padding: 8, gap: 8 }} ListEmptyComponent={<Text allowFontScaling={false} style={styles.empty}>No products yet. Be the first to sell!</Text>} />}
    <Modal visible={selling} animationType="slide" onRequestClose={() => setSelling(false)}><SafeAreaView style={styles.modalPage}><View style={styles.modalHeader}><Pressable onPress={() => setSelling(false)}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable><Text allowFontScaling={false} style={styles.modalTitle}>Sell a product</Text><View style={{ width: 30 }} /></View><ScrollView contentContainerStyle={styles.form}><Pressable onPress={() => void pickImages()} style={styles.photoPicker}><Text allowFontScaling={false} style={styles.photoPickerText}>{images.length ? `${images.length} photo${images.length === 1 ? '' : 's'} selected` : 'Add photos (up to 6)'}</Text></Pressable><TextInput allowFontScaling={false} value={form.title} onChangeText={(title) => setForm({ ...form, title })} placeholder="Product name" placeholderTextColor="#97989F" style={styles.input} maxLength={100} /><TextInput allowFontScaling={false} value={form.description} onChangeText={(description) => setForm({ ...form, description })} placeholder="Description" placeholderTextColor="#97989F" style={[styles.input, styles.textArea]} multiline maxLength={2000} /><TextInput allowFontScaling={false} value={form.price} onChangeText={(price) => setForm({ ...form, price })} placeholder="Price (UGX)" placeholderTextColor="#97989F" keyboardType="numeric" style={styles.input} /><TextInput allowFontScaling={false} value={form.location} onChangeText={(location) => setForm({ ...form, location })} placeholder="Location" placeholderTextColor="#97989F" style={styles.input} /><TextInput allowFontScaling={false} value={form.phone} onChangeText={(phone) => setForm({ ...form, phone })} placeholder="Phone (optional)" placeholderTextColor="#97989F" keyboardType="phone-pad" style={styles.input} /><Text allowFontScaling={false} style={styles.fieldLabel}>Category</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}>{CATEGORIES.slice(1).map((c) => <Pressable key={c} onPress={() => setForm({ ...form, category: c })} style={[styles.category, form.category === c && styles.categoryActive]}><Text allowFontScaling={false} style={[styles.categoryText, form.category === c && styles.categoryTextActive]}>{c}</Text></Pressable>)}</ScrollView><Pressable onPress={() => setForm({ ...form, delivery: !form.delivery })} style={styles.checkRow}><Text allowFontScaling={false} style={styles.checkBox}>{form.delivery ? '✓' : ''}</Text><Text allowFontScaling={false} style={styles.checkLabel}>Delivery available</Text></Pressable><Pressable onPress={() => void post()} disabled={!!busy} style={styles.postButton}><Text allowFontScaling={false} style={styles.postText}>{busy || 'Post to Market'}</Text></Pressable></ScrollView></SafeAreaView></Modal>
    <Modal visible={!!open} animationType="slide" onRequestClose={() => setOpen(null)}><SafeAreaView style={styles.modalPage}>{open && <><View style={styles.modalHeader}><Pressable onPress={() => setOpen(null)}><Text allowFontScaling={false} style={styles.back}>‹</Text></Pressable><Text allowFontScaling={false} numberOfLines={1} style={styles.modalTitle}>{open.title}</Text><View style={{ width: 30 }} /></View><ScrollView>{detailImage ? <Image source={{ uri: detailImage }} style={styles.detailImage} /> : <View style={[styles.detailImage, styles.detailPlaceholder]} />}<View style={styles.detailBody}><Text allowFontScaling={false} style={styles.detailPrice}>{open.currency || 'UGX'} {Number(open.price).toLocaleString()}</Text><Text allowFontScaling={false} style={styles.detailTitle}>{open.title}</Text><View style={styles.detailChips}><Text allowFontScaling={false} style={styles.chip}>{open.category}</Text><Text allowFontScaling={false} style={styles.chip}>{open.condition}</Text><Text allowFontScaling={false} style={styles.chip}>{open.location}</Text>{open.delivery && <Text allowFontScaling={false} style={styles.chip}>Delivery</Text>}</View>{!!open.description && <Text allowFontScaling={false} style={styles.description}>{open.description}</Text>}<Pressable onPress={() => router.push({ pathname: '/profile/[id]', params: { id: open.seller_id } })}><Text allowFontScaling={false} style={styles.seller}>Seller: @{open.seller?.username || 'seller'}</Text></Pressable>{open.seller_id === me ?     <View style={styles.detailActions}><Pressable onPress={() => void updateListing({ is_sold: !open.is_sold })} style={styles.secondaryButton}><Text allowFontScaling={false} style={styles.secondaryText}>{open.is_sold ? 'Mark available' : 'Mark as sold'}</Text></Pressable><Pressable onPress={() => void updateListing(null)} style={styles.deleteButton}><Text allowFontScaling={false} style={styles.secondaryText}>Delete</Text></Pressable></View> : <View style={styles.detailActions}>{me ? <Pressable onPress={() => (setOpen(null), router.navigate({ pathname: '/chat', params: { user: open.seller_id } }))} style={styles.primaryButton}><Text allowFontScaling={false} style={styles.primaryText}>Chat seller</Text></Pressable> : <Pressable onPress={() => router.push('/auth')} style={styles.primaryButton}><Text allowFontScaling={false} style={styles.primaryText}>Sign in to chat</Text></Pressable>}{open.phone && <Pressable onPress={() => void Linking.openURL(`tel:${open.phone?.replace(/[^+\d]/g, '')}`)} style={styles.secondaryButton}><Text allowFontScaling={false} style={styles.secondaryText}>Call seller</Text></Pressable>}</View>}</View></ScrollView></>}</SafeAreaView></Modal>
  </SafeAreaView>;
}

function MarketCard({ item, onPress }: { item: Listing; onPress: () => void }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    if (!supabase || !item.image_paths?.[0]) return;
    void supabase.storage.from('market-media').createSignedUrl(item.image_paths[0], 86400).then(({ data }) => setImage(data?.signedUrl ?? ''));
  }, [item.id]);
  return <Pressable onPress={onPress} style={styles.card}>{image ? <Image source={{ uri: image }} style={styles.cardImage} /> : <View style={[styles.cardImage, styles.detailPlaceholder]} />}<View style={styles.cardBody}><Text allowFontScaling={false} numberOfLines={1} style={styles.cardTitle}>{item.title}</Text><Text allowFontScaling={false} style={styles.cardPrice}>{item.currency || 'UGX'} {Number(item.price).toLocaleString()}</Text><Text allowFontScaling={false} numberOfLines={1} style={styles.cardLocation}>• {item.location}</Text>{item.is_sold && <Text allowFontScaling={false} style={styles.sold}>SOLD</Text>}</View></Pressable>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#000000' }, header: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)', paddingBottom: 8 }, headerRow: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 }, back: { color: '#fff', fontSize: 34, width: 30 }, marketTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 }, title: { fontFamily: 'display', color: '#fff', fontSize: 22, fontWeight: '900' }, sellButton: { backgroundColor: PINK, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7 }, sellText: { color: '#fff', fontWeight: '900' }, signIn: { color: PINK, fontWeight: '800' }, search: { color: '#fff', backgroundColor: '#1A1B1E', borderRadius: 22, marginHorizontal: 12, paddingHorizontal: 14, height: 42 }, categories: { gap: 6, paddingHorizontal: 12, paddingTop: 8 }, category: { borderRadius: 16, backgroundColor: '#1A1B1E', paddingHorizontal: 12, paddingVertical: 7 }, categoryActive: { backgroundColor: PINK }, categoryText: { color: '#bbb', fontSize: 12, fontWeight: '700' }, categoryTextActive: { color: '#fff' }, empty: { color: '#97989F', textAlign: 'center', marginTop: 40 },
  card: { flex: 1, maxWidth: '48.5%', overflow: 'hidden', borderRadius: 16, backgroundColor: '#151618' }, cardImage: { width: '100%', aspectRatio: 1 }, detailPlaceholder: { backgroundColor: '#1A1B1E' }, cardBody: { padding: 9 }, cardTitle: { color: '#fff', fontWeight: '800', fontSize: 13 }, cardPrice: { fontFamily: 'display', color: PINK, fontWeight: '900', marginTop: 4 }, cardLocation: { color: '#97989F', fontSize: 11, marginTop: 4 }, sold: { color: '#fff', backgroundColor: '#b42424', alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 6, marginTop: 5, fontSize: 10, fontWeight: '900' },
  modalPage: { flex: 1, backgroundColor: '#000000' }, modalHeader: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.10)' }, modalTitle: { color: '#fff', fontSize: 16, fontWeight: '800', maxWidth: '75%' }, form: { padding: 16, gap: 10 }, photoPicker: { height: 120, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' }, photoPickerText: { color: '#fff', fontWeight: '800' }, input: { color: '#fff', backgroundColor: '#1A1B1E', borderRadius: 10, paddingHorizontal: 12, minHeight: 48 }, textArea: { minHeight: 100, textAlignVertical: 'top', paddingTop: 12 }, fieldLabel: { color: '#97989F', fontSize: 12, marginTop: 4 }, checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }, checkBox: { width: 22, height: 22, borderRadius: 5, borderWidth: 1, borderColor: '#97989F', color: PINK, textAlign: 'center', lineHeight: 20 }, checkLabel: { color: '#fff' }, postButton: { backgroundColor: PINK, borderRadius: 12, alignItems: 'center', padding: 15, marginTop: 8 }, postText: { color: '#fff', fontWeight: '900' },
  detailImage: { width: '100%', aspectRatio: 1 }, detailBody: { padding: 16 }, detailPrice: { fontFamily: 'display', color: PINK, fontSize: 26, fontWeight: '900' }, detailTitle: { color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 8 }, detailChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }, chip: { color: '#ddd', backgroundColor: '#1A1B1E', borderRadius: 14, paddingHorizontal: 9, paddingVertical: 6, fontSize: 11 }, description: { color: '#bbb', marginTop: 12 }, seller: { color: PINK, fontWeight: '800', marginTop: 14 }, detailActions: { flexDirection: 'row', gap: 8, marginTop: 16 }, primaryButton: { backgroundColor: PINK, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 }, primaryText: { color: '#fff', fontWeight: '800' }, secondaryButton: { backgroundColor: '#1A1B1E', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 }, secondaryText: { color: '#fff', fontWeight: '800' }, deleteButton: { backgroundColor: '#79242f', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 12 },
});
