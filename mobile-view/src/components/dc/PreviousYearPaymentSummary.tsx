/** V1.2 §4.2 — previous-year payment figures for a renewal school (information only, no threshold). */
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { apiService } from '../../services/api';
import { colors } from '../../theme/colors';

type Summary = {
  previousYear: string;
  isRenewal: boolean;
  billed: number;
  /** billed minus BDE returns (credit notes), RET-07 */
  billable?: number;
  paid: number;
  creditNotes: number;
  netPaid: number;
  pendingAmount: number;
  balance: number;
  pct: number | null;
  payments: Array<{ _id: string; amount: number; status: string; paymentMethod?: string; paymentDate?: string; creditNote?: boolean; refNo?: string }>;
};

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function previousYearLine(s: Summary | null): string {
  if (!s) return '';
  if (!s.isRenewal) return `Previous year (${s.previousYear}): no deal — new school`;
  return `Previous year (${s.previousYear}): billable ${inr(s.billable ?? s.billed)}, paid ${inr(s.netPaid)}${s.pct === null ? '' : ` (${s.pct}%)`}`;
}

export default function PreviousYearPaymentSummary({ dcId }: { dcId: string }) {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    apiService
      .get(`/dc/${dcId}/previous-year-summary`)
      .then((d: Summary) => { if (alive) setData(d); })
      .catch((e: any) => { if (alive) setError(e?.response?.data?.message || e?.message || 'Previous-year payments unavailable'); });
    return () => { alive = false; };
  }, [dcId]);

  if (error) return <Text style={styles.muted}>Previous year: {error}</Text>;
  if (!data) return <Text style={styles.muted}>Previous year: loading…</Text>;

  return (
    <View style={styles.box}>
      <Text style={styles.line}>{previousYearLine(data)}</Text>
      {data.isRenewal && (
        <TouchableOpacity onPress={() => setOpen((v) => !v)}>
          <Text style={styles.link}>{open ? 'Hide breakdown' : 'Breakdown'}</Text>
        </TouchableOpacity>
      )}
      {open && (
        <View style={styles.breakdown}>
          <Text style={styles.small}>Billed: {inr(data.billed)} · Returns (credit notes): {inr(data.creditNotes)} · Billable: {inr(data.billable ?? data.billed)} · Paid (approved): {inr(data.paid)}</Text>
          <Text style={styles.small}>Pending / on hold: {inr(data.pendingAmount)} · Balance: {inr(data.balance)}</Text>
          {data.payments.length ? data.payments.map((p) => (
            <Text key={p._id} style={styles.small}>
              {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString('en-IN') : '-'} · {inr(p.amount)} · {p.creditNote ? 'Credit note' : p.paymentMethod || '-'} · {p.status}{p.refNo ? ` · Ref ${p.refNo}` : ''}
            </Text>
          )) : <Text style={styles.small}>No payments recorded for {data.previousYear}.</Text>}
          <Text style={styles.muted}>For information only — the Senior Coordinator decides; there is no fixed % rule.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 6, width: '100%' },
  line: { color: colors.error, fontWeight: '600', fontSize: 13 },
  link: { color: colors.primary, textDecorationLine: 'underline', fontSize: 12, marginTop: 2 },
  breakdown: { marginTop: 6, padding: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 6, backgroundColor: colors.backgroundMuted },
  small: { fontSize: 12, color: colors.textPrimary, marginBottom: 2 },
  muted: { fontSize: 12, color: colors.textTertiary },
});
