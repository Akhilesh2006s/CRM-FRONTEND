import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { colors } from '../../theme/colors';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, EmptyState, Badge, SectionTitle } from '../../ui/Kit';
import { apiService } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { leaveTypeLabel, leaveDayTypeLabel, leaveDayCount, formatLeaveDays } from '../../lib/leaveTypes';
import LeaveApprovalStatus from '../../components/leaves/LeaveApprovalStatus';
import LeavePaymentBreakdown from '../../components/leaves/LeavePaymentBreakdown';
import PeriodFilter, { type Period, currentMonthPeriod, overlapsPeriod, periodLabel, leaveYearPeriod, leaveDaysInPeriod, leavePayInPeriod } from '../../components/PeriodFilter';
import { type Holiday, type LeaveBalance, allocationOf, longDay, shortDay } from '../../lib/leavePolicy';

export default function LeavesApprovedScreen({ navigation }: any) {
  const { user } = useAuth();
  const [leaves, setLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [period, setPeriod] = useState<Period>(() => currentMonthPeriod());
  // Leaves whose dates touch the chosen month / date / range.
  const shown = useMemo(() => leaves.filter((l) => overlapsPeriod(period, l.startDate, l.endDate)), [leaves, period]);
  // Month (or picked dates): requests, approved / pending days, and how the approved days were paid.
  const totals = useMemo(() => {
    const sum = (st: string) => shown.filter((l) => (l.status || 'Pending') === st).reduce((n, l) => n + leaveDaysInPeriod(l, period), 0);
    const approved = shown.filter((l) => l.status === 'Approved');
    const paid = approved.reduce((n, l) => n + leavePayInPeriod(l, period).paid, 0);
    const lop = approved.reduce((n, l) => n + leavePayInPeriod(l, period).lop, 0);
    return { approved: sum('Approved'), pending: sum('Pending'), paid, lop };
  }, [shown, period]);
  // Leave year (April – March): approved leave days taken.
  const year = useMemo(() => leaveYearPeriod(), []);
  const takenThisYear = useMemo(
    () => leaves.filter((l) => l.status === 'Approved').reduce((n, l) => n + leaveDaysInPeriod(l, year), 0),
    [leaves, year]
  );

  useEffect(() => {
    loadData();
  }, [user?._id]);

  const loadData = async () => {
    if (!user?._id) return;
    try {
      setLoading(true);
      const year = new Date().getFullYear();
      const [data, bal, hol] = await Promise.all([
        apiService.get(`/leaves?employeeId=${user._id}`),
        apiService.get('/leaves/balance').catch(() => null),
        apiService.get(`/holidays?year=${year}`).catch(() => null),
      ]);
      setLeaves(Array.isArray(data) ? data : []);
      setBalance((bal as LeaveBalance) || null);
      setHolidays(Array.isArray((hol as any)?.holidays) ? (hol as any).holidays : []);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to load approved leaves');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const formatDate = (dateString?: string) => {
    if (!dateString) return '-';
    try {
      return new Date(dateString).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch {
      return '-';
    }
  };

  return (
    <ScreenShell
      title="My Leaves"
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={onRefresh}
      headerRight={
        <TouchableOpacity style={styles.applyBtn} onPress={() => navigation.navigate('LeaveRequest')} hitSlop={8}>
          <Text style={styles.applyText}>+ Apply</Text>
        </TouchableOpacity>
      }
    >
      <Card>
        <Text style={styles.totalTitle}>{`Leave year · ${periodLabel(year)}`}</Text>
        <View style={styles.totalRow}>
          <View style={styles.totalCell}>
            <Text style={styles.totalLabel}>Balance leaves</Text>
            <Text style={[styles.bigValue]}>{balance ? balance.monthlyPaidLeave.remaining : '—'}</Text>
          </View>
          <View style={styles.totalCell}>
            <Text style={styles.totalLabel}>Comp-Offs available</Text>
            <Text style={[styles.bigValue, styles.green]}>{balance ? balance.compOff.available : '—'}</Text>
          </View>
          <View style={styles.totalCell}>
            <Text style={styles.totalLabel}>Leaves taken</Text>
            <Text style={[styles.bigValue, styles.amber]}>{formatLeaveDays(takenThisYear)}</Text>
          </View>
        </View>
        {balance ? (
          <Text style={styles.muted}>
            {`${balance.compOff.earned} Comp-Offs earned, ${balance.compOff.used} used${balance.compOff.resetsOn ? ` · reset on ${longDay(balance.compOff.resetsOn)}` : ''}`}
          </Text>
        ) : null}
      </Card>
      <PeriodFilter value={period} onChange={setPeriod} />
      <Card>
        <Text style={styles.totalTitle}>{`Leave count · ${periodLabel(period)}`}</Text>
        <View style={styles.totalRow}>
          <View style={styles.totalCell}><Text style={styles.totalLabel}>Requests</Text><Text style={styles.totalValue}>{shown.length}</Text></View>
          <View style={styles.totalCell}><Text style={styles.totalLabel}>Approved</Text><Text style={[styles.totalValue, styles.green]}>{formatLeaveDays(totals.approved)}</Text></View>
          <View style={styles.totalCell}><Text style={styles.totalLabel}>Pending</Text><Text style={[styles.totalValue, styles.amber]}>{formatLeaveDays(totals.pending)}</Text></View>
        </View>
        <View style={[styles.totalRow, styles.secondRow]}>
          <View style={styles.totalCell}><Text style={styles.totalLabel}>Paid leave</Text><Text style={[styles.totalValue, styles.green]}>{formatLeaveDays(totals.paid)}</Text></View>
          <View style={styles.totalCell}><Text style={styles.totalLabel}>Loss of pay</Text><Text style={[styles.totalValue, totals.lop > 0 ? styles.red : null]}>{formatLeaveDays(totals.lop)}</Text></View>
          <View style={styles.totalCell} />
        </View>
      </Card>
      {shown.length === 0 ? (
        <EmptyState
          icon="🗓️"
          title={leaves.length === 0 ? 'No leave requests yet' : 'No leaves in this period'}
          message={leaves.length === 0 ? 'Tap Apply to request a leave.' : 'Pick another month or date.'}
        />
      ) : (
        shown.map((leave) => (
          <Card key={leave._id}>
            <CardTitle
              title={leaveTypeLabel(leave.leaveType)}
              subtitle={`${formatLeaveDays(leaveDayCount(leave))} · ${leaveDayTypeLabel(leave)}`}
            />
            <InfoRow label="From" value={formatDate(leave.startDate)} />
            <InfoRow label="To" value={formatDate(leave.endDate)} />
            <InfoRow label="Reason" value={leave.reason} />
            <View style={styles.statusWrap}>
              <LeaveApprovalStatus leave={{ ...leave, status: leave.status || 'Pending' }} showRejectionReason />
            </View>
            <LeavePaymentBreakdown allocation={allocationOf(leave)} />
          </Card>
        ))
      )}

      <SectionTitle>Holidays Worked</SectionTitle>
      <Card>
        {(balance?.holidayWorked || []).length === 0 ? (
          <Text style={styles.muted}>No Sundays or company holidays worked yet.</Text>
        ) : (
          (balance?.holidayWorked || []).map((h) => (
            <View key={h.date} style={styles.listRow}>
              <Text style={styles.listText}>{shortDay(h.date)} · {h.name}</Text>
              <Badge label="Comp-Off Earned" tone="success" />
            </View>
          ))
        )}
      </Card>

      <SectionTitle>{`Company Holidays (${holidays.length} / 12)`}</SectionTitle>
      <Card>
        {holidays.length === 0 ? (
          <Text style={styles.muted}>HR has not added this year's holiday calendar yet.</Text>
        ) : (
          holidays.map((h) => (
            <View key={h._id} style={styles.listRow}>
              <Text style={styles.listText}>{h.name}</Text>
              <Text style={styles.muted}>{longDay(h.date)}</Text>
            </View>
          ))
        )}
      </Card>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  applyBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.accent },
  applyText: { color: colors.primaryDark, fontWeight: '700', fontSize: 14 },
  muted: { color: '#6B7280', fontSize: 13 },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, gap: 8 },
  listText: { color: '#111827', fontSize: 14, flexShrink: 1 },
  bigValue: { fontSize: 20, fontWeight: '700', color: colors.primaryDark, marginTop: 2 },
  secondRow: { marginTop: 10 },
  totalTitle: { fontSize: 13, fontWeight: '700', color: '#111827', marginBottom: 8 },
  totalRow: { flexDirection: 'row', gap: 6 },
  totalCell: { flex: 1 },
  totalLabel: { fontSize: 11, color: '#6B7280', textTransform: 'uppercase' },
  totalValue: { fontSize: 15, fontWeight: '700', color: colors.primaryDark, marginTop: 2 },
  green: { color: '#047857' },
  amber: { color: '#B45309' },
  red: { color: '#B91C1C' },
  statusWrap: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#EEF2F7' },
});
