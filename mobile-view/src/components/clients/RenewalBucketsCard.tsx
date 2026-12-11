/**
 * Clients → Renewal: four status lists for BDE (and managers).
 * PO Dropped / DC Dropped / Ever Clients (Droppers) / Clients for Renewal.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { apiService } from '../../services/api';
import { colors } from '../../theme/colors';
import { WebButton } from '../../ui/WebPrimitives';

export type RenewalBucketRow = {
  _id: string;
  school_name?: string;
  school_code?: string;
  contact_person?: string;
  contact_mobile?: string;
  zone?: string;
  city?: string;
  location?: string;
  assignedName?: string;
  statusTag?: string;
  hasOpenRenewalLead?: boolean;
  isDropper?: boolean;
};

type Buckets = {
  poDropped: RenewalBucketRow[];
  dcDropped: RenewalBucketRow[];
  everDroppers: RenewalBucketRow[];
  clientsForRenewal: RenewalBucketRow[];
};

type BucketKey = keyof Buckets;

const SECTIONS: { key: BucketKey; title: string; hint: string; tone: string }[] = [
  { key: 'poDropped', title: 'PO Dropped', hint: 'PO this year, DC not completed', tone: '#FEF3C7' },
  { key: 'dcDropped', title: 'DC Dropped', hint: 'DC completed this year', tone: '#D1FAE5' },
  { key: 'everDroppers', title: 'Ever Clients (Droppers)', hint: 'Past clients with Not Renewed', tone: '#FFE4E6' },
  { key: 'clientsForRenewal', title: 'Clients for Renewal', hint: 'Earlier clients, no PO this year', tone: '#E0F2FE' },
];

export function RenewalBucketsCard({
  refreshKey = 0,
  onSelectSchool,
}: {
  refreshKey?: number;
  onSelectSchool: (schoolId: string, leadId: string) => void;
}) {
  const [buckets, setBuckets] = useState<Buckets>({
    poDropped: [],
    dcDropped: [],
    everDroppers: [],
    clientsForRenewal: [],
  });
  const [active, setActive] = useState<BucketKey>('clientsForRenewal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingId, setStartingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiService.get('/dc-orders/renewal-buckets');
      const data = res?.data || {};
      setBuckets({
        poDropped: Array.isArray(data.poDropped) ? data.poDropped : [],
        dcDropped: Array.isArray(data.dcDropped) ? data.dcDropped : [],
        everDroppers: Array.isArray(data.everDroppers) ? data.everDroppers : [],
        clientsForRenewal: Array.isArray(data.clientsForRenewal) ? data.clientsForRenewal : [],
      });
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Could not load renewal schools.');
      setBuckets({ poDropped: [], dcDropped: [], everDroppers: [], clientsForRenewal: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const startRenewal = async (row: RenewalBucketRow) => {
    setStartingId(row._id);
    try {
      const res = await apiService.post('/leads/renewal/start', { school_id: row._id });
      const leadId = String(res?.lead?._id || '');
      if (!leadId) throw new Error('Renewal lead was not created.');
      onSelectSchool(row._id, leadId);
    } catch (e: any) {
      const message = e?.response?.data?.message || e?.message || 'Could not start renewal.';
      if (typeof alert === 'function') alert(message);
    } finally {
      setStartingId('');
    }
  };

  const rows = buckets[active] || [];

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Renewal section</Text>
      <Text style={styles.sub}>
        Status lists for your schools. Tap Renew to open the Lead page (Renewal / Not Renewal for past products, Hot / Warm for others).
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {SECTIONS.map((section) => {
          const count = (buckets[section.key] || []).length;
          const selected = active === section.key;
          return (
            <TouchableOpacity
              key={section.key}
              style={[styles.tab, { backgroundColor: section.tone }, selected && styles.tabActive]}
              onPress={() => setActive(section.key)}
            >
              <Text style={[styles.tabTitle, selected && styles.tabTitleActive]}>{section.title}</Text>
              <Text style={styles.tabCount}>{count}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={styles.hint}>{SECTIONS.find((s) => s.key === active)?.hint}</Text>

      {loading ? (
        <Text style={styles.muted}>Loading…</Text>
      ) : error ? (
        <View style={styles.errorRow}>
          <Text style={styles.error}>{error}</Text>
          <WebButton title="Retry" variant="outline" onPress={() => void load()} />
        </View>
      ) : rows.length === 0 ? (
        <Text style={styles.muted}>No schools in this status.</Text>
      ) : (
        <View style={styles.list}>
          {rows.map((row) => (
            <View key={row._id} style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>
                  {row.school_name || '—'}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {row.statusTag || SECTIONS.find((s) => s.key === active)?.title}
                  {' · '}
                  {row.school_code || '—'}
                  {' · '}
                  {row.zone || row.city || '—'}
                  {row.hasOpenRenewalLead ? ' · open lead' : ''}
                </Text>
              </View>
              <WebButton
                title={startingId === row._id ? '…' : 'Renew'}
                onPress={() => void startRenewal(row)}
                disabled={startingId === row._id}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 14,
  },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 4, marginBottom: 10 },
  tabs: { gap: 8, paddingBottom: 8 },
  tab: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 120,
  },
  tabActive: { borderColor: '#2563EB', borderWidth: 2 },
  tabTitle: { fontSize: 12, fontWeight: '700', color: '#334155' },
  tabTitleActive: { color: '#1D4ED8' },
  tabCount: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  hint: { fontSize: 11, color: colors.textMuted, marginBottom: 8 },
  muted: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: 16 },
  errorRow: { gap: 8, alignItems: 'center', paddingVertical: 8 },
  error: { fontSize: 13, color: '#B91C1C', textAlign: 'center' },
  list: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
    backgroundColor: '#fff',
  },
  rowText: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  meta: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
