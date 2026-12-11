import React, { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { apiService } from '../services/api';
import { WebButton, WebInput, WebSelect } from '../ui/WebPrimitives';
import { payableDayLines, type GpsInterval, type LegacyVehicle, type PayableDay } from '../lib/payableTravel';
import DayRouteCard from './DayRouteCard';

type Employee = { _id: string; name: string };
const keys = ['fixedStart', 'home'] as const;

export default function PayableRouteAdmin() {
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [employee, setEmployee] = useState('');
  const [date, setDate] = useState(() => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
  const [fields, setFields] = useState<string[]>();
  const [route, setRoute] = useState<PayableDay>();
  const [busy, setBusy] = useState(false);
  const endpoint = `/field-day/payable-route-anchors/${employee}`;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (error: any) { Alert.alert('Payable route', error.message || 'Request failed.'); }
    finally { setBusy(false); }
  };
  const loadRoute = async () => {
    setRoute(await apiService.get(`/field-day/payable-route?employeeId=${encodeURIComponent(employee)}&date=${encodeURIComponent(date)}`));
  };
  if (!employees) return <WebButton title="Payable-route administration" disabled={busy}
    onPress={() => run(async () => setEmployees(await apiService.get('/field-day/home-locations')))} />;

  return <View style={{ gap: 8 }}>
    <WebSelect label="Employee" value={employee} disabled={busy} items={employees.map((row) => ({ label: row.name, value: row._id }))}
      onValueChange={(value) => { setEmployee(value); setFields(undefined); setRoute(undefined); }} />
    {employee ? <>
      <WebButton title="Load fixed start and home" disabled={busy} onPress={() => run(async () => {
        const anchors = await apiService.get(endpoint);
        setFields(keys.flatMap((key) => [String(anchors[key]?.latitude ?? ''), String(anchors[key]?.longitude ?? '')]));
      })} />
      {fields ? <>
        {fields.map((value, i) => <View key={i}>
          <Text>{i < 2 ? 'Fixed start' : 'Return home'} {i % 2 ? 'longitude' : 'latitude'}</Text>
          <WebInput value={value} onChangeText={(text) => setFields(fields.map((item, n) => n === i ? text : item))} />
        </View>)}
        <WebButton title="Save anchors" disabled={busy} onPress={() => run(async () => {
          const body = Object.fromEntries(keys.map((key, i) => {
            const [lat, lng] = fields.slice(i * 2, i * 2 + 2).map((value) => value.trim());
            if (!lat && !lng) return [key, null];
            if (!lat || !lng || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) throw new Error('Enter both coordinates or clear both.');
            return [key, { latitude: Number(lat), longitude: Number(lng) }];
          }));
          await apiService.put(endpoint, body);
          Alert.alert('Saved', 'The new anchors apply at the next Start Day.');
        })} />
      </> : null}
      <WebInput value={date} editable={!busy} placeholder="YYYY-MM-DD (IST)" onChangeText={(value) => { setDate(value); setRoute(undefined); }} />
      <WebButton title="Load GPS review" disabled={busy} onPress={() => run(loadRoute)} />
      {route?.status === 'unavailable' ? <Text>Payable route unavailable</Text> : route &&
        payableDayLines(route).map((line, i) => <Text key={i}>{line}</Text>)}
      {route && route.status !== 'unavailable' && <DayRouteCard employeeId={employee} date={route.day || date} title="Actual GPS trace" />}
      {route?.sessions?.filter((session) => session.endAt).map((session) => (
        <ReviewSession key={`${session.id}:${session.reviewedAt || ''}`} session={session} busy={busy}
          legacyLegs={route.legs.filter((leg) => leg.attendanceId === session.id && leg.legacyReviewEligible)}
          save={(personalIntervals, legacyVehicles) => run(async () => {
            await apiService.put(`/field-day/payable-route/${session.id}/gps-review`, { personalIntervals, legacyVehicles });
            await loadRoute();
          })} />
      ))}
    </> : null}
  </View>;
}

function ReviewSession({ session, legacyLegs, busy, save }: {
  session: NonNullable<PayableDay['sessions']>[number]; legacyLegs: PayableDay['legs']; busy: boolean;
  save: (intervals: GpsInterval[], legacyVehicles: LegacyVehicle[]) => void;
}) {
  const [intervals, setIntervals] = useState(session.personalIntervals);
  const [legacyVehicles, setLegacyVehicles] = useState(session.legacyVehicles ?? []);
  return <View style={{ gap: 6 }}>
    <Text>Session {new Date(session.startAt).toLocaleString()} · {session.reviewedAt ? 'Reviewed' : 'Unreviewed'}</Text>
    <Text>Check the raw GPS trace first. Record every personal interval with an explicit time zone, such as +05:30.</Text>
    {legacyLegs.map(({ visitId, schoolName }) => visitId && <WebSelect key={visitId} disabled={busy}
      label={`${schoolName || 'School'} verified travel mode`}
      items={[{ label: 'Keep pending', value: 'pending' }, { label: 'Bike', value: 'Bike' }, { label: 'Car', value: 'Car' }]}
      value={legacyVehicles.find((row) => row.visitId === visitId)?.vehicle ?? 'pending'} onValueChange={(vehicle) => {
        const remaining = legacyVehicles.filter((row) => row.visitId !== visitId);
        setLegacyVehicles(vehicle === 'Bike' || vehicle === 'Car' ? [...remaining, { visitId, vehicle }] : remaining);
      }} />)}
    {intervals.map((entry, i) => <View key={i}>
      {(['startAt', 'endAt'] as const).map((key) => <WebInput key={key} value={entry[key]}
        placeholder={key === 'startAt' ? 'Personal interval start' : 'Personal interval end'}
        onChangeText={(text) => setIntervals(intervals.map((row, n) => n === i ? { ...row, [key]: text } : row))} />)}
      <WebButton title="Remove interval" onPress={() => setIntervals(intervals.filter((_, n) => n !== i))} />
    </View>)}
    <WebButton title="Add personal interval" onPress={() => setIntervals([...intervals, { startAt: '', endAt: '' }])} />
    <WebButton title="Confirm reviewed GPS" disabled={busy} onPress={() => {
      if (intervals.some((row) => [row.startAt, row.endAt].some((value) => !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)))) {
        return Alert.alert('GPS review', 'Include an explicit time zone on each interval.');
      }
      save(intervals, legacyVehicles);
    }} />
  </View>;
}
