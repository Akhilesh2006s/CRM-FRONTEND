import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, Modal } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiService } from '../services/api';
import { getCurrentLocation } from '../services/location';
import { navigateRoot } from '../navigation/navigationRef';
import { WebButton, WebInput, WebLabel } from '../ui/WebPrimitives';
import SchoolVisitForm from './SchoolVisitForm';
import { lockedLabel, quoteFields, type RouteLeg, type RouteQuote, type Vehicle } from '../lib/payableTravel';
import { previewSchoolRoute, useSchoolQuote } from '../services/payableRoute';

type OpenVisit = { _id: string; schoolName: string; schoolCode?: string; leadId?: string | null; inboundLeg?: RouteLeg };
type FieldPermissionRequest = { _id: string; status: 'pending' | 'approved' | 'rejected'; reason?: string; remarks?: string } | null;
/** Office-day field work permission (server /field-day/today permissionState). */
export type FieldPermissionState = 'no_day' | 'allowed' | 'pending' | 'rejected' | 'required';
export type FieldDayState = {
  checkedIn: boolean;
  fieldWorkAllowed: boolean;
  openVisit: OpenVisit | null;
  permission?: FieldPermissionRequest;
  permissionState?: FieldPermissionState;
  permissionApproverName?: string;
} | null;
export type VisitSchool = { schoolName: string; schoolCode?: string; leadId?: string };

const apiError = (e: any, fallback: string) => e?.response?.data?.message || e?.message || fallback;
const norm = (v?: string | null) => String(v || '').trim().toLowerCase();

/** Labels shared by the school card, the follow-up lock and the request form. */
export const FIELD_APPROVAL_LABELS = {
  request: 'Request field work approval',
  needed: 'School check-in needs field work approval for today.',
  startDay: 'Start Day first to check in at this school.',
};

/** Today's field day (Start Day, open school visit), loaded once per screen and on focus. */
export function useFieldDay() {
  const [day, setDay] = useState<FieldDayState>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiService.get('/field-day/today');
      setDay(data || null);
    } catch {
      setDay(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );
  return { day, reload, loading };
}

export const sameSchool = (v: OpenVisit, s: VisitSchool) =>
  (s.leadId && v.leadId && String(v.leadId) === String(s.leadId)) ||
  (norm(s.schoolCode) && norm(v.schoolCode) === norm(s.schoolCode)) ||
  (!norm(s.schoolCode) && norm(v.schoolName) === norm(s.schoolName));

/** Field work permission state; falls back to the raw fields when the server is older. */
export function fieldPermissionStateOf(day: FieldDayState): FieldPermissionState {
  if (!day || !day.checkedIn) return 'no_day';
  if (day.fieldWorkAllowed) return 'allowed';
  if (day.permissionState) return day.permissionState;
  if (day.permission?.status === 'pending') return 'pending';
  if (day.permission?.status === 'rejected') return 'rejected';
  return 'required';
}

export const fieldApprovalWaitingText = (day: FieldDayState) =>
  `Field work approval requested — waiting for ${day?.permissionApproverName || 'your approver'}.`;

export const fieldApprovalRejectedText = (day: FieldDayState) =>
  `Field work approval was rejected${day?.permission?.remarks ? `: ${day.permission.remarks}` : ''}. You can request again.`;

/** Go to My Field Day (Start Day / attendance). */
export const openFieldDay = () => {
  navigateRoot('FieldDay');
};

/** Check in at a school from its card (GPS; the server checks the school distance). */
export async function checkInAtSchool(school: VisitSchool, quote: RouteQuote | null) {
  const here = await getCurrentLocation();
  return apiService.post('/field-day/visits/entry', {
    schoolName: school.schoolName,
    schoolCode: school.schoolCode,
    leadId: school.leadId,
    latitude: here.latitude,
    longitude: here.longitude,
    accuracy: here.accuracy,
    ...quoteFields(quote),
  });
}

export function confirmSchoolCheckIn(school: VisitSchool, onDone: () => Promise<void>) {
  const choose = async (vehicle: Vehicle) => {
    try {
      const quote = await previewSchoolRoute(school.schoolCode, vehicle);
      Alert.alert('Check in at school', quote ? lockedLabel(quote.leg, true) : 'Route distance is unavailable for this visit.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Check In', onPress: async () => {
          try {
            await checkInAtSchool(school, quote);
            await onDone();
          } catch (error: any) {
            Alert.alert('Could not check in', apiError(error, 'Preview the route again.'));
          }
        } },
      ]);
    } catch (error: any) {
      Alert.alert('Could not preview route', apiError(error, 'Try again.'));
    }
  };
  Alert.alert('Choose travel mode', school.schoolName, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Bike', onPress: () => void choose('Bike') },
    { text: 'Car', onPress: () => void choose('Car') },
  ]);
}
/**
 * Request field work approval for an office day: same fields as My Field Day (reason required,
 * schools / places optional), POST /field-day/permission.
 */
export function FieldApprovalRequestModal({
  visible,
  onClose,
  onSent,
  schoolName,
}: {
  visible: boolean;
  onClose: () => void;
  onSent: () => Promise<void> | void;
  /** Pre-fills the places with the school the user is looking at. */
  schoolName?: string;
}) {
  const [reason, setReason] = useState('');
  const [places, setPlaces] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setError(null);
      setPlaces((p) => p || schoolName || '');
    }
  }, [visible, schoolName]);

  const submit = async () => {
    if (!reason.trim()) {
      setError('Enter why you need to go to the field.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiService.post('/field-day/permission', { reason: reason.trim(), places: places.trim() });
      setReason('');
      setPlaces('');
      onClose();
      await onSent();
      Alert.alert('Request sent', 'Field work approval requested. You can check in at schools once it is approved.');
    } catch (e: any) {
      const message = apiError(e, 'Could not send the request');
      // A request is already waiting (409): refresh so the card shows it.
      if (e?.response?.status === 409 || /already waiting/i.test(message)) {
        onClose();
        await onSent();
        Alert.alert('Already requested', message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{FIELD_APPROVAL_LABELS.request}</Text>
          <Text style={styles.note}>
            You started the day at the office. Your approver must allow field work before you can check in at schools.
          </Text>
          <WebLabel>Reason *</WebLabel>
          <WebInput placeholder="Why do you need to go to the field?" value={reason} onChangeText={setReason} />
          <WebLabel>Schools / places</WebLabel>
          <WebInput placeholder="Where you will go" value={places} onChangeText={setPlaces} />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.sheetActions}>
            <View style={{ flex: 1 }}>
              <WebButton title="Cancel" variant="outline" onPress={onClose} disabled={busy} />
            </View>
            <View style={{ flex: 1 }}>
              <WebButton title="Send request" onPress={submit} loading={busy} />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * School visit Check In right on a school card. There is no separate Check Out: once checked in,
 * the visit form's Submit & Check Out ends the visit (shown here unless the parent shows the form).
 * On an office day without field work approval it shows the request state and the action.
 */
export default function SchoolVisitActions({
  school,
  day,
  reload,
  formShown,
  forFollowUpLead = false,
}: {
  school: VisitSchool;
  day: FieldDayState;
  reload: () => Promise<void>;
  /** The parent already shows the visit form for this school. */
  formShown?: boolean;
  /** Follow-up Leads: hide Purpose of visit / Training on the embedded visit form. */
  forFollowUpLead?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [vehicle, setVehicle] = useState<Vehicle>('Bike');
  const preview = useSchoolQuote(school.schoolCode, vehicle, fieldPermissionStateOf(day) === 'allowed' && !day?.openVisit);
  if (!day) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (e: any) {
      Alert.alert('Could not continue', apiError(e, 'Something went wrong'));
    } finally {
      setBusy(false);
    }
  };

  const checkIn = () =>
    run(async () => {
      try {
        const visit = await checkInAtSchool(school, preview.quote);
        Alert.alert('Checked in', visit.inboundLeg ? lockedLabel(visit.inboundLeg) : school.schoolName);
      } catch (error) {
        preview.refresh();
        throw error;
      }
    });

  const visit = day.openVisit;
  const permission = fieldPermissionStateOf(day);
  let body: React.ReactNode;
  if (permission === 'no_day') {
    body = (
      <>
        <Text style={styles.note}>{FIELD_APPROVAL_LABELS.startDay}</Text>
        <TouchableOpacity style={[styles.btn, styles.outline]} onPress={openFieldDay} activeOpacity={0.8}>
          <Text style={styles.outlineText}>Start Day</Text>
        </TouchableOpacity>
      </>
    );
  } else if (permission === 'pending') {
    body = <Text style={styles.wait}>{fieldApprovalWaitingText(day)}</Text>;
  } else if (permission === 'required' || permission === 'rejected') {
    body = (
      <>
        <Text style={permission === 'rejected' ? styles.error : styles.note}>
          {permission === 'rejected' ? fieldApprovalRejectedText(day) : FIELD_APPROVAL_LABELS.needed}
        </Text>
        <TouchableOpacity style={[styles.btn, styles.request]} onPress={() => setRequestOpen(true)} activeOpacity={0.8}>
          <Text style={styles.btnText}>{FIELD_APPROVAL_LABELS.request}</Text>
        </TouchableOpacity>
        <FieldApprovalRequestModal
          visible={requestOpen}
          onClose={() => setRequestOpen(false)}
          onSent={reload}
          schoolName={school.schoolName}
        />
      </>
    );
  } else if (visit && sameSchool(visit, school)) {
    body = formShown ? (
      <Text style={styles.note}>Checked in. Fill the visit form and tap Submit & Check Out.</Text>
    ) : (
      <SchoolVisitForm
        visitId={visit._id}
        schoolName={visit.schoolName}
        inboundLeg={visit.inboundLeg}
        history={[]}
        onDone={reload}
        forFollowUpLead={forFollowUpLead}
      />
    );
  } else if (visit) {
    body = <Text style={styles.note}>Checked in at {visit.schoolName}. Check out there first.</Text>;
  } else {
    body = (
      <>
      <RouteQuoteControls vehicle={vehicle} setVehicle={setVehicle} preview={preview} />
      <TouchableOpacity style={[styles.btn, styles.in]} onPress={checkIn} disabled={busy || preview.loading || !!preview.error} activeOpacity={0.8}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Check In</Text>}
      </TouchableOpacity>
      </>
    );
  }
  return <View style={styles.wrap}>{body}</View>;
}

export function RouteQuoteControls({ vehicle, setVehicle, preview }: {
  vehicle: Vehicle; setVehicle: (vehicle: Vehicle) => void; preview: ReturnType<typeof useSchoolQuote>;
}) {
  return (
    <View style={styles.wrap}>
      <TouchableOpacity onPress={() => setVehicle(vehicle === 'Bike' ? 'Car' : 'Bike')}>
        <Text style={styles.outlineText}>Travel mode: {vehicle} · Change</Text>
      </TouchableOpacity>
      <Text style={styles.note}>{preview.loading ? 'Loading route preview…' : preview.error ||
        (preview.quote ? lockedLabel(preview.quote.leg, true) : 'Route distance unavailable')}</Text>
      <TouchableOpacity onPress={preview.refresh}><Text style={styles.outlineText}>Refresh route preview</Text></TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 10, gap: 8 },
  btn: { borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  in: { backgroundColor: '#16A34A' },
  out: { backgroundColor: '#DC2626' },
  request: { backgroundColor: '#2563EB' },
  outline: { borderWidth: 1, borderColor: '#2563EB', backgroundColor: '#fff' },
  outlineText: { color: '#2563EB', fontWeight: '700', fontSize: 15 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  note: { color: '#64748B', fontSize: 13 },
  wait: { color: '#B45309', fontSize: 13, fontWeight: '600' },
  error: { color: '#DC2626', fontSize: 13 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 28, gap: 6 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
