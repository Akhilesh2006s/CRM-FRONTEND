import React, { useCallback, useState } from 'react';
import { View, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenShell from '../../ui/ScreenShell';
import { WebButton } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, ChipRow } from '../../ui/Kit';
import { apiService } from '../../services/api';

type Person = { _id: string; name?: string; empCode?: string; role?: string; zone?: string };
type End = { latitude?: number; longitude?: number; at?: string; eventType?: string };
type Segment = {
  _id: string;
  employeeId: Person | null;
  day: string;
  seq: number;
  from?: End;
  to?: End;
  status: 'pending' | 'failed' | 'ok';
  error?: string;
  attempts?: number;
};
type GpsFailure = {
  _id: string;
  employeeId: Person | null;
  day: string;
  eventType: string;
  status: 'failed' | 'denied' | 'timeout' | 'unavailable' | 'stale';
  errorMessage?: string;
  recordedAt: string;
  capturedAt?: string;
};

/** Same labels as the web page /dashboard/tracking/distance-exceptions. */
const EVENT_LABELS: Record<string, string> = {
  start_day: 'Start Day',
  end_day: 'End Day',
  lead_submit: 'Lead submit',
  expense_submit: 'Expense submit',
  leave_submit: 'Leave submit',
  visit_submit: 'Visit submit',
  school_entry: 'School check-in',
  school_exit: 'School check-out',
  form_submit: 'Form submit',
  payment_submit: 'Payment submit',
  sample_request_submit: 'Sample request submit',
  stock_return_submit: 'Return submit',
  dc_submit: 'DC submit',
  lead_close: 'Lead close',
  feedback_submit: 'Feedback submit',
  warehouse_submit: 'Warehouse receipt submit',
  reconcile_submit: 'Return reconcile submit',
  dc_raise: 'DC raise',
  dc_po_submit: 'PO submit',
  dc_grid_submit: 'DC grid submit',
  dc_delivery: 'DC delivery submit',
  sale_submit: 'Sale submit',
  training_request_submit: 'Training request submit',
  expense_resubmit: 'Expense resubmit',
  empdc_return: 'Employee kit return',
  lead_update: 'Lead update',
  lead_convert: 'Convert to client',
};
const FAILURE_LABELS: Record<GpsFailure['status'], string> = {
  failed: 'Failed',
  denied: 'Permission denied',
  timeout: 'Timed out',
  unavailable: 'Not available',
  stale: 'Stale fix (older than 2 min)',
};

const time = (v?: string) =>
  v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '—';
const dateTime = (v?: string) =>
  v
    ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
    : '—';
const point = (e?: End) => (e && Number.isFinite(Number(e.latitude)) ? `${Number(e.latitude).toFixed(5)}, ${Number(e.longitude).toFixed(5)}` : '—');
const endText = (e?: End) => `${EVENT_LABELS[e?.eventType || ''] || e?.eventType || '—'} · ${time(e?.at)} (${point(e)})`;
const person = (p: Person | null) => `${p?.name || '—'}${p?.empCode ? ` (${p.empCode})` : ''}`;

/**
 * Distance exceptions (spec 3.4) and GPS capture failures (spec 3.3) — same roles, labels and data as the
 * web page. Road segments that could not be measured are not counted in the day's km until measured.
 */
export default function DistanceExceptionsScreen() {
  const [tab, setTab] = useState<'distance' | 'gps'>('distance');
  const [segments, setSegments] = useState<Segment[]>([]);
  const [failures, setFailures] = useState<GpsFailure[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      if (tab === 'distance') {
        const data = await apiService.get('/tracking/distance-exceptions');
        setSegments(Array.isArray(data) ? data : []);
      } else {
        const data = await apiService.get('/tracking/gps-failures');
        setFailures(Array.isArray(data) ? data : []);
      }
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not load');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tab]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  const retry = async (id: string) => {
    setBusy(id);
    try {
      await apiService.post(`/tracking/distance-exceptions/${id}/retry`, {});
      Alert.alert('Done', 'Road distance measured');
    } catch (e: any) {
      Alert.alert('Not measured', e?.message || 'Routing still unavailable');
    } finally {
      setBusy('');
      load();
    }
  };

  return (
    <ScreenShell
      title="Distance Exceptions"
      subtitle={
        tab === 'distance'
          ? 'Road distance between GPS hits that could not be calculated. Not counted in the day’s km (pending road distance) until measured.'
          : 'Submissions where no location (or only a fix older than 2 minutes) was available. Last 7 days.'
      }
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <ChipRow
        items={[
          { key: 'distance', label: 'Distance exceptions' },
          { key: 'gps', label: 'GPS capture failures' },
        ]}
        value={tab}
        onChange={(k) => setTab(k as 'distance' | 'gps')}
      />
      {tab === 'distance' ? (
        <>
          {segments.length === 0 ? <EmptyState icon="✅" title="No distance exceptions." /> : null}
          {segments.map((s) => (
            <Card key={s._id}>
              <CardTitle
                title={person(s.employeeId)}
                subtitle={`${s.day} · X${s.seq}`}
                badge={s.status === 'failed' ? 'Failed' : 'Pending'}
                tone={s.status === 'failed' ? 'error' : 'warning'}
              />
              <InfoRow label="From" value={endText(s.from)} />
              <InfoRow label="To" value={endText(s.to)} />
              <InfoRow label="Attempts" value={String(s.attempts || 0)} />
              <InfoRow label="Reason" value={s.error || '—'} />
              <ActionRow>
                <View style={styles.full}>
                  <WebButton title="Retry" variant="outline" onPress={() => retry(s._id)} loading={busy === s._id} />
                </View>
              </ActionRow>
            </Card>
          ))}
        </>
      ) : (
        <>
          {failures.length === 0 ? <EmptyState icon="✅" title="No GPS capture failures." /> : null}
          {failures.map((f) => (
            <Card key={f._id}>
              <CardTitle
                title={person(f.employeeId)}
                subtitle={dateTime(f.recordedAt)}
                badge={FAILURE_LABELS[f.status] || f.status}
                tone={f.status === 'stale' ? 'warning' : 'error'}
              />
              <InfoRow label="Submission" value={EVENT_LABELS[f.eventType] || f.eventType} />
              {f.capturedAt ? <InfoRow label="Fix from" value={dateTime(f.capturedAt)} /> : null}
              <InfoRow label="Reason" value={f.errorMessage || '—'} />
            </Card>
          ))}
        </>
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1 },
});
