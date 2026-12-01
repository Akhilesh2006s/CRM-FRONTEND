import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Text, TouchableOpacity } from 'react-native';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, EmptyState } from '../../ui/Kit';
import { WebInput } from '../../ui/WebPrimitives';
import { apiService } from '../../services/api';
import { colors } from '../../theme/colors';

type School = {
  dcOrderId: string;
  schoolCode: string;
  schoolName: string;
  schoolPhone: string;
  contactPerson: string;
  contactMobile: string;
  alternateContactPerson?: string;
  alternateContactMobile?: string;
  address?: string;
  area?: string;
  city?: string;
  zone?: string;
  leadLocation?: { latitude: number; longitude: number; address?: string } | null;
  bdeName?: string;
};

/**
 * V1.2 §8.1-8.2 My Schools (same as web): the client schools of the BDEs assigned to this trainer,
 * with the school phone, code, name, the location captured with the lead and the contact person.
 * Check-in and the feedback form are on Attendance → Field Day.
 */
export default function TrainingTrainerMyScreen() {
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await apiService.get('/trainers/me/schools');
      setSchools(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load your schools');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return schools;
    return schools.filter((s) => [s.schoolName, s.schoolCode, s.city, s.area, s.contactPerson].some((v) => String(v || '').toLowerCase().includes(t)));
  }, [schools, q]);

  return (
    <ScreenShell
      title="My Schools"
      subtitle="Client schools of the BDEs assigned to you. Check in and submit the feedback form (PDF) from Attendance → Field Day. One feedback form per day."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <WebInput placeholder="Search school, code, area or contact" value={q} onChangeText={setQ} />
      {shown.length === 0 ? (
        <EmptyState
          icon="🏫"
          title={schools.length === 0 ? 'No schools yet.' : 'No school matches the search.'}
          message={schools.length === 0 ? 'Admin assigns BDEs to you; their client schools appear here.' : undefined}
        />
      ) : (
        shown.map((s) => (
          <Card key={s.dcOrderId}>
            <CardTitle title={s.schoolName} subtitle={s.schoolCode || undefined} />
            <InfoRow label="School code" value={s.schoolCode || '—'} />
            <InfoRow label="School phone" value={s.schoolPhone || '—'} phone={!!s.schoolPhone} />
            <InfoRow label="Contact person" value={s.contactPerson || '—'} />
            <InfoRow label="Contact mobile" value={s.contactMobile || undefined} phone />
            {s.alternateContactPerson ? (
              <InfoRow label="Other contact" value={`${s.alternateContactPerson}${s.alternateContactMobile ? ` · ${s.alternateContactMobile}` : ''}`} />
            ) : null}
            <InfoRow label="Address" value={[s.leadLocation?.address || s.address, s.area, s.city].filter(Boolean).join(', ') || '—'} />
            <InfoRow
              label="Location (from the lead)"
              value={
                s.leadLocation ? (
                  <TouchableOpacity
                    onPress={() =>
                      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${s.leadLocation!.latitude},${s.leadLocation!.longitude}`)
                    }
                  >
                    <Text style={{ color: colors.primaryDark, fontWeight: '600' }}>
                      {s.leadLocation.latitude.toFixed(5)}, {s.leadLocation.longitude.toFixed(5)}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  'Not captured'
                )
              }
            />
            <InfoRow label="Zone" value={s.zone || undefined} />
            <InfoRow label="BDE" value={s.bdeName || undefined} />
          </Card>
        ))
      )}
    </ScreenShell>
  );
}
