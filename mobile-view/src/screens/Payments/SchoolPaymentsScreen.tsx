/** V1.2 §7 "School payments": one school's payments for the current and previous years (same as web). */
import React, { useEffect, useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import ScreenShell, { PageSection } from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, EmptyState, toneFor } from '../../ui/Kit';
import { apiService } from '../../services/api';
import { colors } from '../../theme/colors';
import { fmtDate, inr } from './paymentHelpers';

type YearRow = {
  year: string;
  billed: number;
  /** billed minus BDE returns (credit notes), RET-07 */
  billable?: number;
  paid: number;
  creditNotes: number;
  pending: number;
  netPaid: number;
  balance: number;
  pct: number | null;
  payments: any[];
};

export default function SchoolPaymentsScreen({ route }: any) {
  const code = String(route?.params?.schoolCode || '');
  const [data, setData] = useState<{ schoolCode: string; schoolName: string; currentYear: string; years: YearRow[] } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiService
      .get(`/payments/school/${encodeURIComponent(code)}`)
      .then((d: any) => { if (alive) setData(d); })
      .catch((e: any) => { if (alive) setError(e?.response?.data?.message || e?.message || 'Could not load the school payments'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [code]);

  return (
    <ScreenShell
      title="School payments"
      subtitle={data ? `${data.schoolName || '—'} · ${data.schoolCode}` : code}
      loading={loading}
    >
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {data && data.years.length === 0 ? <EmptyState icon="💳" title="No deals or payments for this school yet" /> : null}
      {data?.years.map((y) => (
        <PageSection
          key={y.year}
          title={`${y.year}${y.year === data.currentYear ? ' (current year)' : ''}`}
          description={`Billed ${inr(y.billed)} · Paid ${inr(y.netPaid)}${y.pct !== null ? ` (${y.pct}%)` : ''} · Balance ${inr(y.balance)}`}
        >
          {y.creditNotes !== 0 ? <InfoRow label="Returns (credit notes)" value={inr(y.creditNotes)} /> : null}
          {y.creditNotes !== 0 ? <InfoRow label="Billable" value={inr(y.billable ?? y.billed)} /> : null}
          {y.pending > 0 ? <InfoRow label="Pending / hold" value={inr(y.pending)} /> : null}
          {y.payments.length === 0 ? (
            <Text style={styles.muted}>No payments recorded for {y.year}.</Text>
          ) : (
            y.payments.map((p: any) => (
              <Card key={p._id}>
                <CardTitle
                  title={inr(p.amount)}
                  subtitle={fmtDate(p.paymentDate || p.createdAt)}
                  badge={p.status}
                  tone={toneFor(p.status)}
                />
                <InfoRow label="Mode" value={p.adjustmentType === 'credit_note' ? 'Credit note' : p.paymentMethod || '—'} />
                <InfoRow label="Ref No" value={p.refNo || p.referenceNumber || '—'} />
                <InfoRow label="Entered by" value={p.createdBy?.name || '—'} />
                {p.status === 'Rejected' && p.rejectionReason ? <InfoRow label="Reason" value={p.rejectionReason} /> : null}
              </Card>
            ))
          )}
        </PageSection>
      ))}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.error, marginBottom: 8 },
  muted: { color: colors.textTertiary, fontSize: 13 },
});
