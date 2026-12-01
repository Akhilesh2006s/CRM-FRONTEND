import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking, Image, ActivityIndicator, Modal, ScrollView, Alert } from 'react-native';
import { attendanceBadge, attendanceTone } from '../../utils/attendanceStatus';
import { colors } from '../../theme/colors';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState } from '../../ui/Kit';
import { WebLabel, WebInput, WebSelect, WebButton } from '../../ui/WebPrimitives';
import ScreenShell from '../../ui/ScreenShell';
import MessageBanner from '../../components/MessageBanner';
import { attendanceReasonLabel } from '../../components/AttendanceCard';
import { apiService } from '../../services/api';
import DateField from '../../ui/DateField';
import TimeField from '../../ui/TimeField';
import { useAuth } from '../../context/AuthContext';
import { getRoleFlags } from '../../utils/roles';

/** Today's date in India as yyyy-mm-dd. */
function todayIST() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

/** yyyy-mm-dd (India day) to the UTC instants the API filters on. */
function dayRange(day: string) {
  const start = new Date(`${day}T00:00:00+05:30`);
  return { from: start.toISOString(), to: new Date(start.getTime() + 86400000 - 1).toISOString() };
}

type RosterRow = {
  _id: string;
  startTime?: string;
  endTime?: string;
  reviewStatus?: string;
  attendanceReason?: string;
  town?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  source?: 'login_selfie' | 'manual';
  mode?: 'office' | 'field';
  remarks?: string;
  /** Closed by the system at midnight (End Day not done). */
  autoClosed?: boolean;
  correctedAt?: string;
  correctionReason?: string;
  employeeId?: { _id?: string; name?: string; empCode?: string; role?: string; zone?: string } | string;
};

/** ISO instant -> { day: 'YYYY-MM-DD', time: 'HH:mm' } in India time. */
function splitIST(v?: string) {
  if (!v) return { day: '', time: '' };
  const s = new Date(new Date(v).getTime() + 330 * 60000).toISOString();
  return { day: s.slice(0, 10), time: s.slice(11, 16) };
}
/** India day + time -> ISO instant. */
const fromIST = (day: string, time: string) => new Date(`${day}T${time || '00:00'}:00+05:30`).toISOString();

type Correction = {
  row: RosterRow;
  startDay: string;
  startTime: string;
  endDay: string;
  endTime: string;
  status: string;
  mode: string;
  remarks: string;
  reason: string;
};

const STATUS_ITEMS = [
  { label: 'Counts (no review)', value: 'none' },
  { label: 'Review pending', value: 'pending' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected (does not count)', value: 'rejected' },
];
const MODE_ITEMS = [
  { label: 'Office', value: 'office' },
  { label: 'Field', value: 'field' },
];

const ROLE_LABELS: Record<string, string> = {
  'Executive Manager': 'Zonal Manager',
  Manager: 'Product Manager',
  Executive: 'BDE',
  'Sales BDE': 'BDE',
  Employee: 'BDE',
};

function formatEmployeeCode(value?: string | null, fallback = '—') {
  const raw = String(value || '').trim();
  if (!raw) return fallback;
  const withoutPrefix = raw.replace(/^VESPL/i, '');
  return `VESPL${/^\d+$/.test(withoutPrefix) ? withoutPrefix.padStart(4, '0') : withoutPrefix}`;
}

function when(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
}

/** Team attendance roster — web app/dashboard/employees/attendance/page.tsx (GET /attendance/roster). */
export default function AttendanceRosterScreen() {
  const [rows, setRows] = useState<RosterRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  /** Day shown; any past day can be picked (same as web Team Attendance). */
  const [day, setDay] = useState(todayIST());
  /** Selfies opened on this screen: photo data URL, 'loading' or 'none'. */
  const [selfies, setSelfies] = useState<Record<string, string>>({});
  // Spec 5.2: only Admin / Super Admin correct attendance (never their own); others only view. Same as web.
  const { user } = useAuth();
  const canCorrect = getRoleFlags(user as any).isAdmin || Boolean((user as any)?.isSuperAdmin);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const openCorrection = (row: RosterRow) => {
    const s = splitIST(row.startTime);
    const e = splitIST(row.endTime);
    setCorrection({
      row,
      startDay: s.day,
      startTime: s.time,
      endDay: e.day,
      endTime: e.time,
      status: row.reviewStatus || 'none',
      mode: row.mode || 'field',
      remarks: row.remarks || '',
      reason: '',
    });
  };

  const toggleSelfie = async (id: string) => {
    if (selfies[id]) {
      setSelfies(({ [id]: _, ...rest }) => rest);
      return;
    }
    setSelfies((s) => ({ ...s, [id]: 'loading' }));
    try {
      const res = await apiService.get(`/attendance/${id}/photo`);
      setSelfies((s) => ({ ...s, [id]: res?.photo || 'none' }));
    } catch {
      setSelfies((s) => ({ ...s, [id]: 'none' }));
    }
  };

  const load = useCallback(async () => {
    try {
      const query = day ? `?fromDate=${encodeURIComponent(dayRange(day).from)}&toDate=${day}` : '';
      const data = await apiService.get(`/attendance/roster${query}`);
      const list: RosterRow[] = Array.isArray(data) ? data : [];
      const { from, to } = day ? dayRange(day) : { from: '', to: '' };
      setRows(day ? list.filter((r) => r.startTime && r.startTime >= from && r.startTime <= to) : list);
      setError('');
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load attendance');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [day]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const saveCorrection = async () => {
    if (!correction) return;
    if (correction.reason.trim().length < 5) {
      Alert.alert('Correct attendance', 'Enter the reason for the correction (at least 5 characters).');
      return;
    }
    const r = correction.row;
    const s0 = splitIST(r.startTime);
    const e0 = splitIST(r.endTime);
    const body: Record<string, unknown> = { reason: correction.reason.trim() };
    if (correction.startDay && (correction.startDay !== s0.day || correction.startTime !== s0.time)) {
      body.startTime = fromIST(correction.startDay, correction.startTime);
    }
    if (correction.endDay && correction.endTime && (correction.endDay !== e0.day || correction.endTime !== e0.time)) {
      body.endTime = fromIST(correction.endDay, correction.endTime);
    }
    if (correction.status !== (r.reviewStatus || 'none')) body.status = correction.status;
    if (correction.mode !== (r.mode || 'field')) body.mode = correction.mode;
    if (correction.remarks !== (r.remarks || '')) body.remarks = correction.remarks;
    setSaving(true);
    try {
      await apiService.put(`/attendance/${r._id}/correct`, body);
      setNotice('Attendance corrected');
      setCorrection(null);
      load();
    } catch (e: any) {
      Alert.alert('Correct attendance', e?.response?.data?.message || e?.message || 'Could not correct attendance');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenShell
      title="Team Attendance"
      subtitle="Who started and ended their day."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <Card>
        <WebLabel>Day</WebLabel>
        <DateField value={day} onChange={(v) => setDay(v || todayIST())} maximumDate={new Date()} />
      </Card>
      {error ? <MessageBanner type="error" message={error} onDismiss={() => setError('')} /> : null}
      {notice ? <MessageBanner type="success" message={notice} onDismiss={() => setNotice('')} /> : null}
      {!error && rows.length === 0 ? <EmptyState icon="🕒" title="No attendance" message="No records for this day." /> : null}
      {rows.map((row) => {
        const employee = typeof row.employeeId === 'object' && row.employeeId ? row.employeeId : null;
        const location = [row.town, row.pincode].filter(Boolean).join(' - ') || '—';
        const hasCoords = typeof row.latitude === 'number' && typeof row.longitude === 'number';
        return (
          <Card key={row._id}>
            <CardTitle
              title={employee?.name || '—'}
              subtitle={[
                formatEmployeeCode(employee?.empCode),
                employee?.role ? ROLE_LABELS[employee.role] || employee.role : '',
                employee?.zone || '',
              ]
                .filter(Boolean)
                .join(' · ')}
              badge={attendanceBadge(row, 'Checked out', 'Checked in')}
              tone={attendanceTone(row)}
            />
            <InfoRow label="Start" value={when(row.startTime)} />
            <InfoRow label="End" value={when(row.endTime)} />
            <InfoRow label="Location" value={location} />
            <InfoRow label="Reason" value={attendanceReasonLabel(row.attendanceReason)} />
            {row.autoClosed ? <Text style={styles.autoClosed}>Auto-closed at midnight</Text> : null}
            {row.correctedAt ? (
              <Text style={styles.corrected}>Corrected{row.correctionReason ? `: ${row.correctionReason}` : ''}</Text>
            ) : null}
            {selfies[row._id] === 'loading' ? <ActivityIndicator style={{ marginTop: 8 }} /> : null}
            {selfies[row._id] === 'none' ? <Text style={styles.meta}>No photo saved for this check-in.</Text> : null}
            {selfies[row._id] && !['loading', 'none'].includes(selfies[row._id]) ? (
              <Image source={{ uri: selfies[row._id] }} style={styles.selfie} resizeMode="contain" />
            ) : null}
            <ActionRow>
              <TouchableOpacity style={styles.action} onPress={() => toggleSelfie(row._id)}>
                <Text style={styles.link}>
                  {selfies[row._id] ? 'Hide selfie' : 'View selfie'}
                  {row.source === 'login_selfie' ? ' (app selfie)' : ''}
                </Text>
              </TouchableOpacity>
              {hasCoords ? (
                <TouchableOpacity
                  style={styles.action}
                  onPress={() => Linking.openURL(`https://www.google.com/maps?q=${row.latitude},${row.longitude}`).catch(() => {})}
                >
                  <Text style={styles.link}>Map</Text>
                </TouchableOpacity>
              ) : null}
              {canCorrect ? (
                employee?._id && String(employee._id) === String((user as any)?._id) ? (
                  <Text style={styles.meta}>Own record</Text>
                ) : (
                  <TouchableOpacity style={styles.action} onPress={() => openCorrection(row)}>
                    <Text style={styles.link}>Correct</Text>
                  </TouchableOpacity>
                )
              ) : null}
            </ActionRow>
          </Card>
        );
      })}
      <Modal visible={!!correction} transparent animationType="slide" onRequestClose={() => setCorrection(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.sheetTitle}>Correct attendance</Text>
              <Text style={styles.meta}>
                {correction && typeof correction.row.employeeId === 'object' ? correction.row.employeeId?.name : ''} · India time. The
                change and the reason are recorded in the audit log.
              </Text>
              {correction ? (
                <View style={{ marginTop: 12 }}>
                  <WebLabel>Check in</WebLabel>
                  <DateField value={correction.startDay} onChange={(v) => setCorrection({ ...correction, startDay: v })} maximumDate={new Date()} />
                  <TimeField value={correction.startTime} onChange={(v) => setCorrection({ ...correction, startTime: v })} />
                  <WebLabel>Check out</WebLabel>
                  <DateField value={correction.endDay} onChange={(v) => setCorrection({ ...correction, endDay: v })} maximumDate={new Date()} />
                  <TimeField value={correction.endTime} onChange={(v) => setCorrection({ ...correction, endTime: v })} />
                  <WebSelect label="Status" value={correction.status} onValueChange={(v) => setCorrection({ ...correction, status: v })} items={STATUS_ITEMS} />
                  <WebSelect label="Mode" value={correction.mode} onValueChange={(v) => setCorrection({ ...correction, mode: v })} items={MODE_ITEMS} />
                  <WebLabel>Remarks</WebLabel>
                  <WebInput value={correction.remarks} onChangeText={(v) => setCorrection({ ...correction, remarks: v })} />
                  <WebLabel>Reason for correction *</WebLabel>
                  <WebInput value={correction.reason} onChangeText={(v) => setCorrection({ ...correction, reason: v })} />
                  <View style={styles.sheetButtons}>
                    <WebButton title="Cancel" variant="outline" onPress={() => setCorrection(null)} />
                    <WebButton title={saving ? 'Saving…' : 'Save correction'} onPress={() => void saveCorrection()} disabled={saving} />
                  </View>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  meta: { fontSize: 13, color: colors.textTertiary, marginTop: 8 },
  selfie: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: colors.border, marginTop: 8 },
  action: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    backgroundColor: colors.backgroundLight,
  },
  link: { fontSize: 14, fontWeight: '600', color: colors.primaryDark },
  autoClosed: { fontSize: 12, color: '#B45309', marginTop: 6 },
  corrected: { fontSize: 12, color: '#0369A1', marginTop: 4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: colors.backgroundLight, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16 },
  sheetTitle: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  sheetButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 12 },
});
