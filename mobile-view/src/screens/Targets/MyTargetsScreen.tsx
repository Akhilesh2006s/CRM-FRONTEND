import React, { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, toneFor, SectionTitle } from '../../ui/Kit';
import { WebLabel, WebInput, WebButton, WebSelect } from '../../ui/WebPrimitives';
import { apiService } from '../../services/api';

type Target = {
  _id: string;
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

/** V1.2 §11.1: a BDE initiates their monthly target; only their sales hierarchy sees it (same as web My Targets). */
export default function MyTargetsScreen() {
  const now = new Date();
  const blank = () => ({ periodMonth: String(now.getMonth() + 1), periodYear: String(now.getFullYear()), targetAmount: '', targetUnits: '', notes: '' });
  const [rows, setRows] = useState<Target[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Target | null>(null);
  const [form, setForm] = useState(blank());

  const load = useCallback(async () => {
    try {
      const data = await apiService.get('/sales-targets/mine');
      setRows(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load targets');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const reset = () => {
    setEditing(null);
    setForm(blank());
  };

  const submit = async () => {
    setSaving(true);
    try {
      const body = {
        periodMonth: Number(form.periodMonth),
        periodYear: Number(form.periodYear),
        targetAmount: form.targetAmount,
        targetUnits: form.targetUnits,
        notes: form.notes,
      };
      if (editing) await apiService.put(`/sales-targets/${editing._id}`, body);
      else await apiService.post('/sales-targets', body);
      Alert.alert('Saved', editing ? 'Target updated' : 'Target submitted');
      reset();
      load();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save the target');
    } finally {
      setSaving(false);
    }
  };

  const withdraw = (row: Target) =>
    Alert.alert('Withdraw', 'Withdraw this target?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiService.put(`/sales-targets/${row._id}`, { withdraw: true });
            load();
          } catch (e: any) {
            Alert.alert('Error', e?.message || 'Could not withdraw');
          }
        },
      },
    ]);

  return (
    <ScreenShell
      title="My Targets"
      subtitle="Visible only to you, your Zonal Manager, Regional Manager and higher, Admin and Super Admin."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <Card>
        <CardTitle title={editing ? `Edit target · ${MONTHS[editing.periodMonth - 1]} ${editing.periodYear}` : 'New target'} />
        <WebSelect
          label="Month"
          value={form.periodMonth}
          disabled={!!editing}
          onValueChange={(v) => setForm((f) => ({ ...f, periodMonth: v }))}
          items={MONTHS.map((m, i) => ({ label: m, value: String(i + 1) }))}
        />
        <WebLabel>Year</WebLabel>
        <WebInput keyboardType="number-pad" editable={!editing} value={form.periodYear} onChangeText={(v) => setForm((f) => ({ ...f, periodYear: v }))} />
        <WebLabel>Target amount (₹) *</WebLabel>
        <WebInput keyboardType="numeric" value={form.targetAmount} onChangeText={(v) => setForm((f) => ({ ...f, targetAmount: v }))} />
        <WebLabel>Target units</WebLabel>
        <WebInput keyboardType="number-pad" value={form.targetUnits} onChangeText={(v) => setForm((f) => ({ ...f, targetUnits: v }))} />
        <WebLabel>Notes</WebLabel>
        <WebInput value={form.notes} onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))} />
        <View style={{ height: 8 }} />
        <WebButton title={saving ? 'Saving…' : editing ? 'Save changes' : 'Submit target'} onPress={submit} loading={saving} />
        {editing ? <WebButton title="Cancel" variant="outline" onPress={reset} /> : null}
      </Card>
      <SectionTitle>Targets</SectionTitle>
      {rows.length === 0 ? (
        <EmptyState icon="🎯" title="No targets yet." />
      ) : (
        rows.map((row) => (
          <Card key={row._id}>
            <CardTitle title={`${MONTHS[row.periodMonth - 1]} ${row.periodYear}`} badge={row.status} tone={toneFor(row.status)} />
            <InfoRow label="Target amount" value={money(row.targetAmount)} />
            <InfoRow label="Units" value={row.targetUnits == null ? undefined : String(row.targetUnits)} />
            <InfoRow label="Notes" value={row.notes || undefined} />
            {row.status === 'Acknowledged' && row.acknowledgedBy?.name ? (
              <InfoRow label="Acknowledged by" value={`${row.acknowledgedBy.name}${row.reviewRemarks ? ` · ${row.reviewRemarks}` : ''}`} />
            ) : null}
            {row.status === 'Submitted' ? (
              <ActionRow>
                <WebButton
                  title="Edit"
                  variant="outline"
                  onPress={() => {
                    setEditing(row);
                    setForm({
                      periodMonth: String(row.periodMonth),
                      periodYear: String(row.periodYear),
                      targetAmount: String(row.targetAmount),
                      targetUnits: row.targetUnits == null ? '' : String(row.targetUnits),
                      notes: row.notes || '',
                    });
                  }}
                />
                <WebButton title="Withdraw" variant="outline" onPress={() => withdraw(row)} />
              </ActionRow>
            ) : null}
          </Card>
        ))
      )}
    </ScreenShell>
  );
}
