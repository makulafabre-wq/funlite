import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

const PINK = '#fe2c55';

export function FireHub() {
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.heading}>
        <MaterialCommunityIcons name="fire" size={25} color={PINK} />
        <Text style={styles.title}>Fire Live</Text>
      </View>
      <View style={styles.cards}>
        <View style={[styles.card, styles.battle]}>
          <MaterialCommunityIcons name="sword-cross" size={25} color="#fff" />
          <Text style={styles.cardTitle}>1v1 Battle</Text>
          <Text style={styles.cardSubtitle}>3-minute battle</Text>
        </View>
        <View style={styles.card}>
          <MaterialCommunityIcons name="shuffle-variant" size={25} color={PINK} />
          <Text style={styles.cardTitle}>Random Live</Text>
          <Text style={styles.cardSubtitle}>Meet someone new</Text>
        </View>
      </View>
      <View style={styles.groupCard}>
        <View style={styles.groupIcon}><MaterialCommunityIcons name="account-group-outline" size={25} color="#c7a2ff" /></View>
        <View style={styles.groupCopy}>
          <Text style={styles.cardTitle}>Group Live</Text>
          <Text style={styles.cardSubtitle}>Join creators and friends</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color="#aaa" />
      </View>
      <Text style={styles.sectionTitle}>LIVE BATTLES NOW</Text>
      <View style={styles.emptyLive}>
        <MaterialCommunityIcons name="broadcast" size={24} color="#777" />
        <Text style={styles.emptyText}>No battles live right now.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 112, paddingBottom: 92 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 },
  title: { color: '#fff', fontSize: 24, fontWeight: '800' },
  cards: { flexDirection: 'row', gap: 12 },
  card: { flex: 1, minHeight: 128, padding: 15, borderRadius: 16, backgroundColor: '#1b1b1f', borderWidth: StyleSheet.hairlineWidth, borderColor: '#343039', justifyContent: 'center', gap: 8 },
  battle: { backgroundColor: '#6d2458', borderColor: '#a34380' },
  cardTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  cardSubtitle: { color: '#c4bfca', fontSize: 12 },
  groupCard: { flexDirection: 'row', alignItems: 'center', marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: '#17171b', gap: 12 },
  groupIcon: { width: 44, height: 44, borderRadius: 13, backgroundColor: '#30253e', alignItems: 'center', justifyContent: 'center' },
  groupCopy: { flex: 1, gap: 4 },
  sectionTitle: { color: '#a9a4b3', fontSize: 12, fontWeight: '700', letterSpacing: 0.7, marginTop: 30, marginBottom: 8 },
  emptyLive: { minHeight: 104, alignItems: 'center', justifyContent: 'center', gap: 8 },
  emptyText: { color: '#aaa6b4', fontSize: 13 },
});
