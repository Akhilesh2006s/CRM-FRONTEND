/**
 * V1.2 §4.3 — Payments, Returns, Sub-DC and Employee DC / Sample requests open after DC completion.
 * Admin, Super Admin and Senior Coordinator may grant a "Pre-DC exception" (reason required). Same as web.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View, Alert } from 'react-native';
import { apiService } from '../services/api';
import { colors } from '../theme/colors';

export const POST_DC_MODULE_LABELS: Record<string, string> = {
  payments: 'Payments',
  returns: 'Returns',
  sub_dc: 'Sub-DC',
  samples: 'Employee DC / Sample requests',
};
export const PRE_DC_LOCKED_MESSAGE = 'Available after DC completion — ask Admin / Senior Coordinator for a pre-DC exception';

type Override = { _id: string; modules: string[]; reason: string; byName?: string; role?: string; at?: string; revokedAt?: string; dcOrderId?: string };
type Status = {
  completed: boolean;
  modules: Record<string, { allowed: boolean; viaOverride: boolean }>;
  overrides: Override[];
  canGrant: boolean;
};
type Order = { _id: string; dc_code?: string; status?: string; year?: string };

const errMsg = (e: any, fallback: string) => e?.response?.data?.message || e?.message || fallback;

export default function PreDcExceptionPanel({ schoolCode, orders }: { schoolCode?: string; orders: Order[] }) {
  const deals = useMemo(() => orders.filter((o) => o.status !== 'saved'), [orders]);
  const orderId = deals[0]?._id || '';
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [modules, setModules] = useState<string[]>(Object.keys(POST_DC_MODULE_LABELS));
  const [busy, setBusy] = useState(false);

  const query = schoolCode ? `schoolCode=${encodeURIComponent(schoolCode)}` : orderId ? `dcOrderId=${orderId}` : '';
  const reload = useCallback(() => {
    if (!query) return;
    apiService.get(`/dc-orders/post-dc-status?${query}`).then(setStatus).catch(() => setStatus(null));
  }, [query]);
  useEffect(() => { reload(); }, [reload]);

  if (!status || !deals.length) return null;
  const active = status.overrides.filter((o) => !o.revokedAt);

  const grant = async () => {
    if (!reason.trim()) { Alert.alert('Reason required', 'A reason is required for a pre-DC exception.'); return; }
    if (!modules.length) { Alert.alert('Select modules', 'Select at least one module.'); return; }
    setBusy(true);
    try {
      await apiService.post(`/dc-orders/${orderId}/pre-dc-override`, { reason: reason.trim(), modules });
      setOpen(false);
      setReason('');
      reload();
    } catch (e: any) {
      Alert.alert('Error', errMsg(e, 'Could not grant the exception'));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (o: Override) => {
    setBusy(true);
    try {
      await apiService.delete(`/dc-orders/${o.dcOrderId || orderId}/pre-dc-override?reason=Revoked`);
      reload();
    } catch (e: any) {
      Alert.alert('Error', errMsg(e, 'Could not revoke the exception'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>After-DC modules</Text>
      <Text style={styles.text}>DC completed: {status.completed ? 'Yes' : 'Not yet'}</Text>
      {Object.entries(POST_DC_MODULE_LABELS).map(([key, label]) => {
        const m = status.modules[key];
        return (
          <Text key={key} style={[styles.small, { color: m?.allowed ? colors.success : colors.textSecondary }]}>
            {label}: {m?.allowed ? (m.viaOverride ? 'open (pre-DC exception)' : 'open') : 'locked'}
          </Text>
        );
      })}
      {!status.completed && active.length === 0 ? <Text style={styles.muted}>{PRE_DC_LOCKED_MESSAGE}</Text> : null}
      {active.map((o) => (
        <View key={o._id} style={styles.override}>
          <Text style={styles.text}>Pre-DC exception · {o.modules.map((m) => POST_DC_MODULE_LABELS[m] || m).join(', ')}</Text>
          <Text style={styles.small}>Reason: {o.reason}</Text>
          <Text style={styles.muted}>By {o.byName || '—'}{o.role ? ` (${o.role})` : ''}{o.at ? ` · ${new Date(o.at).toLocaleString('en-IN')}` : ''}</Text>
          {status.canGrant ? (
            <TouchableOpacity disabled={busy} onPress={() => revoke(o)}>
              <Text style={styles.link}>Revoke</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {status.canGrant && !status.completed ? (
        open ? (
          <View style={styles.form}>
            {Object.entries(POST_DC_MODULE_LABELS).map(([key, label]) => {
              const on = modules.includes(key);
              return (
                <TouchableOpacity key={key} onPress={() => setModules((prev) => (on ? prev.filter((m) => m !== key) : [...prev, key]))}>
                  <Text style={styles.small}>{on ? '☑' : '☐'} {label}</Text>
                </TouchableOpacity>
              );
            })}
            <TextInput
              style={styles.input}
              placeholder="Reason (required) — e.g. advance payment received before DC"
              value={reason}
              onChangeText={setReason}
              multiline
            />
            <View style={styles.row}>
              <TouchableOpacity disabled={busy} onPress={grant} style={styles.btn}>
                <Text style={styles.btnText}>Grant pre-DC exception</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={busy} onPress={() => setOpen(false)}>
                <Text style={styles.link}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity onPress={() => setOpen(true)}>
            <Text style={styles.link}>Pre-DC exception</Text>
          </TouchableOpacity>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  title: { fontSize: 14, fontWeight: '700', color: colors.primary, marginBottom: 2 },
  text: { fontSize: 13, color: colors.textPrimary },
  small: { fontSize: 12, color: colors.textPrimary },
  muted: { fontSize: 12, color: colors.textSecondary },
  link: { color: colors.primary, fontWeight: '700', marginTop: 4 },
  override: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.warningLight, borderRadius: 6, padding: 6 },
  form: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: 6, gap: 4 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 6, padding: 6, minHeight: 60, backgroundColor: '#FFFFFF', textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  btn: { backgroundColor: colors.primary, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  btnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
});
