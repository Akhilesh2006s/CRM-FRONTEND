import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, toneFor } from '../../ui/Kit';
import { WebLabel, WebInput, WebButton, WebSelect } from '../../ui/WebPrimitives';
import { apiService } from '../../services/api';

type Target = {
  _id: string;
  bdeId?: { _id: string; name?: string; empCode?: string; zone?: string } | null;
  periodMonth: number;
  periodYear: number;
  targetAmount: number;
  targetUnits?: number;
  notes?: string;
  status: 'Submitted' | 'Acknowledged' | 'Withdrawn';
  acknowledgedBy?: { name?: string } | null;
  reviewRemarks?: string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const money = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

/** V1.2 §11.1: targets of the BDEs in this viewer's sales hierarchy (same as web Team Targets). */
export default function TeamTargetsScreen() {
  const [rows, setRows] = useState<Target[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [month, setMonth] = useState('all');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [ackId, setAckId] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs: string[] = [];
      if (month && month !== 'all') qs.push(`month=${encodeURIComponent(month)}`);
      if (year) qs.push(`year=${encodeURIComponent(year)}`);
      const data = await apiService.get(`/sales-targets/team?${qs.join('&')}`);
      setRows(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load targets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [month, year]);
  useEffect(() => {
    load();
  }, [load]);

  const acknowledge = async (row: Target) => {
    setSaving(true);
    try {
      await apiService.put(`/sales-targets/${row._id}/acknowledge`, { remarks });
      setAckId(null);
      setRemarks('');
      Alert.alert('Saved', 'Target acknowledged');
      load();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not acknowledge');
    } finally {
      setSaving(false);
    }
  };

  const total = rows.filter((r) => r.status !== 'Withdrawn').reduce((s, r) => s + (Number(r.targetAmount) || 0), 0);

  return (
    <ScreenShell
      title="Team Targets"
      subtitle="Targets initiated by the BDEs in your sales hierarchy."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <Card>
        <WebSelect
          label="Month"
          value={month}
          onValueChange={setMonth}
          items={[{ label: 'All months', value: 'all' }, ...MONTHS.map((m, i) => ({ label: m, value: String(i + 1) }))]}
        />
        <WebLabel>Year</WebLabel>
        <WebInput keyboardType="number-pad" value={year} onChangeText={setYear} />
        <Text style={{ marginTop: 8 }}>Total (excluding withdrawn): {money(total)}</Text>
      </Card>
      {rows.length === 0 ? (
        <EmptyState icon="🎯" title="No targets for this period." />
      ) : (
        rows.map((row) => (
          <Card key={row._id}>
            <CardTitle
              title={row.bdeId?.name || '—'}
              subtitle={`${MONTHS[row.periodMonth - 1]} ${row.periodYear}${row.bdeId?.zone ? ` · ${row.bdeId.zone}` : ''}`}
              badge={row.status}
              tone={toneFor(row.status)}
            />
            <InfoRow label="Target amount" value={money(row.targetAmount)} />
            <InfoRow label="Units" value={row.targetUnits == null ? undefined : String(row.targetUnits)} />
            <InfoRow label="Notes" value={row.notes || undefined} />
            {row.status === 'Acknowledged' && row.acknowledgedBy?.name ? (
              <InfoRow label="Acknowledged by" value={`${row.acknowledgedBy.name}${row.reviewRemarks ? ` · ${row.reviewRemarks}` : ''}`} />
            ) : null}
            {row.status === 'Submitted' ? (
              ackId === row._id ? (
                <View>
                  <WebLabel>Remarks (optional)</WebLabel>
                  <WebInput value={remarks} onChangeText={setRemarks} />
                  <ActionRow>
                    <WebButton title="Acknowledge" onPress={() => acknowledge(row)} loading={saving} />
                    <WebButton title="Cancel" variant="outline" onPress={() => setAckId(null)} />
                  </ActionRow>
                </View>
              ) : (
                <ActionRow>
                  <WebButton
                    title="Acknowledge"
                    variant="outline"
                    onPress={() => {
                      setAckId(row._id);
                      setRemarks('');
                    }}
                  />
                </ActionRow>
              )
            ) : null}
          </Card>
        ))
      )}
    </ScreenShell>
  );
}
