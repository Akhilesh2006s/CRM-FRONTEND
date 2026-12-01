import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { apiService } from '../services/api';
import { startDayTracking, syncDayTracking } from '../services/tracking';
import DailySelfieCheckInScreen from '../screens/Attendance/DailySelfieCheckInScreen';
import MissedExitCard from './MissedExitCard';
import LogoutButton from './LogoutButton';

/** Logins that are not employees do not mark attendance. */
const NO_CHECK_IN_ROLES = new Set(['Super Admin', 'Vendor', 'Partner', 'Franchise']);

type Missed = {
  visits: { _id: string; schoolName: string; entryAt: string }[];
  attendances: { _id: string; startTime: string }[];
  /** Days the system closed at midnight because End Day was not done (giving a reason is optional). */
  autoClosed?: { _id: string; startTime: string; endTime: string }[];
  count: number;
};

/** Auto-closed days already shown in this app session (the notice never blocks the day). */
const seenAutoClosed = new Set<string>();

/**
 * Holds the app on Start Day (selfie) until today's attendance exists. Checked again when the
 * app comes back to the foreground, so a new day asks for a new Start Day. A school check-out
 * or End Day forgotten on an earlier day must first be filled in with a reason and exit time.
 */
export default function CheckInGate({ children }: { children: React.ReactNode }) {
  const { user, checkAuth } = useAuth();
  const exempt = !user || NO_CHECK_IN_ROLES.has(String(user.role || ''));
  const [state, setState] = useState<'checking' | 'missed' | 'autoClosed' | 'needed' | 'done'>(exempt ? 'done' : 'checking');
  const [missed, setMissed] = useState<Missed | null>(null);

  const check = useCallback(async () => {
    if (exempt) return setState('done');
    try {
      const pending: Missed = await apiService.get('/field-day/missed').catch(() => null);
      if (pending?.count) {
        setMissed(pending);
        return setState('missed');
      }
      const res = await apiService.get('/attendance/today');
      void syncDayTracking(res?.attendance);
      // Before today's Start Day: tell once about a day the system closed at midnight.
      const unseen = res?.checkedIn ? [] : (pending?.autoClosed || []).filter((d) => !seenAutoClosed.has(d._id));
      if (unseen.length) {
        setMissed({ ...pending!, autoClosed: unseen });
        return setState('autoClosed');
      }
      setState(res?.checkedIn ? 'done' : 'needed');
    } catch {
      // Never lock the app out when the server can't answer.
      setState((s) => (s === 'checking' ? 'done' : s));
    }
  }, [exempt]);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void check();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void check();
    }, 10 * 60 * 1000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [check]);

  const report = async (path: string, reason: string, exitTime: string) => {
    try {
      await apiService.post(path, { reason, exitTime });
    } catch (e: any) {
      throw new Error(e?.response?.data?.message || e?.message || 'Could not save.');
    }
    await check();
  };

  if (state === 'checking') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }
  if (state === 'missed' && missed) {
    // School check-outs first: the day can only be ended once every school is closed.
    const visit = missed.visits[0];
    const day = missed.attendances[0];
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{visit ? 'Missed school check-out' : 'Missed End Day'}</Text>
            <Text style={styles.subtitle}>
              Enter the reason and the actual exit time. This is recorded in your history for verification.
            </Text>
          </View>
          <LogoutButton />
        </View>
        {visit ? (
          <MissedExitCard
            key={visit._id}
            title={visit.schoolName}
            startAt={visit.entryAt}
            onSubmit={(reason, exitTime) => report(`/field-day/missed/visit/${visit._id}`, reason, exitTime)}
          />
        ) : day ? (
          <MissedExitCard
            key={day._id}
            title="End Day was not selected"
            startAt={day.startTime}
            onSubmit={(reason, exitTime) => report(`/field-day/missed/day/${day._id}`, reason, exitTime)}
          />
        ) : null}
        {missed.count > 1 ? <Text style={styles.more}>{missed.count - 1} more after this one.</Text> : null}
      </ScrollView>
    );
  }
  if (state === 'autoClosed' && missed?.autoClosed?.length) {
    // Midnight rule: the day was closed automatically at 11:59 PM. A new day can start right away;
    // the reason / actual end time is optional (it then goes for review).
    const day = missed.autoClosed[0];
    const skip = async () => {
      seenAutoClosed.add(day._id);
      await check();
    };
    return (
      <ScrollView style={styles.page} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Day closed automatically</Text>
            <Text style={styles.subtitle}>
              End Day was not done on {new Date(day.startTime).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}, so the
              system closed that day at 11:59 PM. You can start today's day now. Optionally enter the reason and the actual end time.
            </Text>
          </View>
          <LogoutButton />
        </View>
        <MissedExitCard
          key={day._id}
          title="End Day was not selected (optional)"
          startAt={day.startTime}
          onSubmit={async (reason, exitTime) => {
            seenAutoClosed.add(day._id);
            await report(`/field-day/missed/day/${day._id}`, reason, exitTime);
          }}
        />
        <TouchableOpacity style={styles.skip} onPress={() => void skip()} activeOpacity={0.8}>
          <Text style={styles.skipText}>Continue to Start Day</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }
  if (state === 'needed') {
    return (
      <DailySelfieCheckInScreen
        onDone={() => {
          void startDayTracking();
          // The server marks first-time setup done at check-in; refresh so nothing asks again.
          void checkAuth().catch(() => undefined);
          setState('done');
        }}
      />
    );
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingTop: 56 },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16, gap: 8 },
  title: { fontSize: 17, fontWeight: '700', color: '#1E293B' },
  subtitle: { fontSize: 13, color: '#64748B', marginTop: 4, lineHeight: 18 },
  more: { color: '#64748B', fontSize: 13, textAlign: 'center' },
  skip: { marginTop: 12, backgroundColor: '#007AFF', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  skipText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});
