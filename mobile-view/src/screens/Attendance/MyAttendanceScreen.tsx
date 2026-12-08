import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { attendanceBadge, attendanceTone } from '../../utils/attendanceStatus';
import { useFocusEffect } from '@react-navigation/native';
import ScreenShell from '../../ui/ScreenShell';
import MessageBanner from '../../components/MessageBanner';
import AttendanceCard, { attendanceReasonLabel } from '../../components/AttendanceCard';
import { apiService } from '../../services/api';
import PeriodFilter, { type Period, currentMonthPeriod, overlapsPeriod, periodLabel, leaveDaysInPeriod, presentDaysInPeriod } from '../../components/PeriodFilter';
import { useAuth } from '../../context/AuthContext';
import { formatLeaveDays } from '../../lib/leaveTypes';
import { Card, CardTitle, InfoRow, EmptyState, SectionTitle, Badge } from '../../ui/Kit';

type AttendanceRow = {
  _id: string;
  startTime?: string;
  endTime?: string;
  reviewStatus?: string;
  attendanceReason?: string;
  town?: string;
  /** Sunday / company holiday worked (earns a comp-off once End Day is done). */
  holidayWorked?: boolean;
  holidayName?: string;
  compOffEarned?: boolean;
};

function when(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
}

/** Own check-in / check-out plus history — web app/dashboard/attendance/page.tsx */
export default function MyAttendanceScreen() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  // Opens on this month; the filter picks another month, one date or a date range.
  const [period, setPeriod] = useState<Period>(() => currentMonthPeriod());
  const { user } = useAuth();
  const [leaves, setLeaves] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      // The server compares in UTC, so ask from the day before and keep the phone's own dates below.
      const from = new Date(`${period.from}T00:00:00`);
      from.setDate(from.getDate() - 1);
      const fromDate = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
      const history = await apiService.get(`/attendance/history?fromDate=${fromDate}&toDate=${period.to}`);
      setRows(Array.isArray(history) ? history : []);
      // Leaves for the period summary (a failure here only hides the leave count).
      if (user?._id) {
        apiService.get(`/leaves?employeeId=${user._id}`).then((l: any) => setLeaves(Array.isArray(l) ? l : [])).catch(() => setLeaves([]));
      }
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Failed to load attendance');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, user?._id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const shown = useMemo(() => rows.filter((r) => overlapsPeriod(period, r.startTime, r.startTime)), [rows, period]);
  const presentDays = useMemo(() => presentDaysInPeriod(rows, period), [rows, period]);
  const leaveSum = useMemo(() => {
    const sum = (st: string) => leaves.filter((l) => (l.status || 'Pending') === st).reduce((n, l) => n + leaveDaysInPeriod(l, period), 0);
    return { approved: sum('Approved'), pending: sum('Pending') };
  }, [leaves, period]);

  return (
    <ScreenShell
      title="Attendance"
      subtitle="Start your day and end it when you finish."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <AttendanceCard onChange={load} />
      <SectionTitle>History</SectionTitle>
      <PeriodFilter value={period} onChange={(p) => { setLoading(true); setPeriod(p); }} />
      {error ? <MessageBanner type="error" message={error} onDismiss={() => setError('')} /> : null}
      {!error ? (
        <Card style={styles.card}>
          <Text style={styles.sumTitle}>{`Summary · ${periodLabel(period)}`}</Text>
          <View style={styles.sumRow}>
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Total present days</Text>
              <Text style={[styles.sumValue, styles.green]}>{presentDays}</Text>
            </View>
            <View style={styles.sumCell}>
              <Text style={styles.sumLabel}>Leaves</Text>
              <Text style={[styles.sumValue, styles.amber]}>{formatLeaveDays(leaveSum.approved)}</Text>
              {leaveSum.pending > 0 ? <Text style={styles.sumNote}>{`+ ${formatLeaveDays(leaveSum.pending)} pending`}</Text> : null}
            </View>
          </View>
        </Card>
      ) : null}
      {shown.length === 0 && !error ? (
        <EmptyState icon="🕒" title="No attendance in this period" message="Pick another month or date." />
      ) : (
        shown.map((row) => (
          <Card key={row._id} style={styles.card}>
            <CardTitle
              title={attendanceReasonLabel(row.attendanceReason)}
              subtitle={row.town || undefined}
              badge={attendanceBadge(row, 'Ended', 'Open')}
              tone={attendanceTone(row)}
            />
            <InfoRow label="Start" value={when(row.startTime)} />
            <InfoRow label="End" value={when(row.endTime)} />
            {row.holidayWorked ? (
              <View style={styles.badges}>
                <Badge label={`Holiday Worked · ${row.holidayName || ''}`} tone="warning" />
                {row.compOffEarned ? <Badge label="Comp-Off Earned" tone="success" /> : null}
              </View>
            ) : null}
          </Card>
        ))
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14 },
  sumTitle: { fontSize: 13, fontWeight: '700', color: '#111827', marginBottom: 8 },
  sumRow: { flexDirection: 'row', gap: 8 },
  sumCell: { flex: 1 },
  sumLabel: { fontSize: 11, color: '#6B7280', textTransform: 'uppercase' },
  sumValue: { fontSize: 20, fontWeight: '700', marginTop: 2 },
  sumNote: { fontSize: 12, color: '#6B7280', marginTop: 2 },
  green: { color: '#047857' },
  amber: { color: '#B45309' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
});
