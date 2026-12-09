import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { apiService } from '../../services/api';
import { colors } from '../../theme/colors';
import { WebInput } from '../../ui/WebPrimitives';

/** Renewal lists (same tags as backend utils/schoolStatus.js and the web). */
export const RENEWAL_LISTS = [
  { tag: 'PO Dropped', label: 'PO Dropped' },
  { tag: 'DC Dropped', label: 'DC Dropped' },
  { tag: 'Ever Client', label: 'Ever Clients (Droppers)' },
  { tag: 'Client for Renewal', label: 'Clients for Renewal' },
] as const;
type RenewalTag = (typeof RENEWAL_LISTS)[number]['tag'];

export type RenewalSchoolRow = {
  _id: string;
  renewalOrderId?: string;
  school_name?: string;
  school_code?: string;
  contact_person?: string;
  contact_mobile?: string;
  zone?: string;
  area?: string;
  city?: string;
  year?: string;
  statusTag: string;
};

/**
 * Clients → Renewal: the BDE's PO Dropped, DC Dropped, Ever Clients (droppers) and Clients for Renewal.
 * Tapping Renew opens the renewal lead form below for that school (products bought before: Renewed /
 * Not Renewed; other products: Hot / Warm, product-wise). The list folds away so the form is in view.
 */
export function RenewalSchoolsCard({ onRenew, refreshKey = 0 }: { onRenew: (row: RenewalSchoolRow) => void; refreshKey?: number }) {
  const [rows, setRows] = useState<RenewalSchoolRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tag, setTag] = useState<RenewalTag>('Client for Renewal');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<RenewalSchoolRow | null>(null);

  useEffect(() => {
    setLoading(true);
    apiService
      .get('/dc-orders/my-schools')
      .then((res: any) => setRows(Array.isArray(res) ? res : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const q = search.trim().toLowerCase();
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.statusTag === tag &&
          (!q || [r.school_name, r.school_code, r.area, r.city, r.contact_person].some((v) => String(v || '').toLowerCase().includes(q)))
      ),
    [rows, tag, q]
  );
  const count = (t: RenewalTag) => rows.filter((r) => r.statusTag === t).length;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Schools for renewal</Text>
      {picked ? (
        <View style={styles.pickedRow}>
          <Text style={styles.pickedText} numberOfLines={2}>{`Renewing ${picked.school_name || 'school'} — fill the lead below.`}</Text>
          <TouchableOpacity onPress={() => setPicked(null)} hitSlop={8}>
            <Text style={styles.link}>Show lists</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {RENEWAL_LISTS.map((l) => (
              <TouchableOpacity key={l.tag} onPress={() => setTag(l.tag)} style={[styles.chip, tag === l.tag && styles.chipOn]}>
                <Text style={[styles.chipText, tag === l.tag && styles.chipTextOn]}>{`${l.label} (${count(l.tag)})`}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <WebInput placeholder="Search school, code, area…" value={search} onChangeText={setSearch} />
          {loading ? (
            <Text style={styles.muted}>Loading…</Text>
          ) : shown.length === 0 ? (
            <Text style={styles.muted}>No schools in this list.</Text>
          ) : (
            <ScrollView style={styles.list} nestedScrollEnabled>
              {shown.map((r) => (
                <View key={r._id} style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={styles.name} numberOfLines={1}>{r.school_name || '—'}</Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {[r.school_code, [r.area, r.city].filter(Boolean).join(', '), r.year].filter(Boolean).join(' · ') || '—'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.renewBtn}
                    onPress={() => {
                      setPicked(r);
                      onRenew(r);
                    }}
                  >
                    <Text style={styles.renewText}>Renew</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 14, marginBottom: 12, gap: 8 },
  title: { fontSize: 16, fontWeight: '700', color: '#111827' },
  chips: { gap: 6, paddingVertical: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#059669', borderColor: '#059669' },
  chipText: { fontSize: 13, color: '#374151' },
  chipTextOn: { color: '#fff', fontWeight: '600' },
  list: { maxHeight: 320 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F3F4F6' },
  rowText: { flex: 1 },
  name: { fontSize: 14, fontWeight: '600', color: '#111827' },
  muted: { fontSize: 12, color: '#6B7280' },
  renewBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: colors.primary },
  renewText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  pickedRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pickedText: { flex: 1, fontSize: 13, color: '#065F46' },
  link: { color: colors.primary, fontWeight: '600', fontSize: 13 },
});
