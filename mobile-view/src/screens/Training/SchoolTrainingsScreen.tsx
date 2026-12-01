import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, toneFor } from '../../ui/Kit';
import { WebInput, WebButton } from '../../ui/WebPrimitives';
import { apiService } from '../../services/api';
import { openFeedbackFile } from '../../lib/feedbackFile';

type Row = {
  visitId: string;
  day: string;
  schoolName: string;
  schoolCode: string;
  trainerName: string;
  activityType: string;
  product: string;
  checkInAt?: string;
  feedbackAt?: string | null;
  durationMinutes?: number | null;
  status: string;
  hasFeedback: boolean;
};

const time = (v?: string | null) => (v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—');

/** V1.2 §8.4: the BDE sees each trainer visit at their schools and its day status (same as web School Trainings). */
export default function SchoolTrainingsScreen() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await apiService.get('/training-feedback/school-trainings');
      setRows(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load trainings');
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
    if (!t) return rows;
    return rows.filter((r) => [r.schoolName, r.schoolCode, r.trainerName, r.product].some((v) => String(v || '').toLowerCase().includes(t)));
  }, [rows, q]);

  return (
    <ScreenShell
      title="School Trainings"
      subtitle="Trainer visits at your schools. Training Completed once the trainer submits the day's feedback form."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <WebInput placeholder="Search school, code, trainer or product" value={q} onChangeText={setQ} />
      {shown.length === 0 ? (
        <EmptyState icon="🎓" title="No trainer visits at your schools yet." />
      ) : (
        shown.map((r) => (
          <Card key={r.visitId}>
            <CardTitle title={r.schoolName} subtitle={`${r.day}${r.schoolCode ? ` · ${r.schoolCode}` : ''}`} badge={r.status} tone={toneFor(r.status)} />
            <InfoRow label="Trainer" value={r.trainerName || '—'} />
            <InfoRow label="Activity" value={[r.activityType, r.product].filter(Boolean).join(' · ') || '—'} />
            <InfoRow
              label="Check-in → Feedback"
              value={`${time(r.checkInAt)} → ${time(r.feedbackAt)}${r.durationMinutes != null && r.feedbackAt ? ` (${r.durationMinutes} min)` : ''}`}
            />
            {r.hasFeedback ? (
              <ActionRow>
                <WebButton title="View PDF" variant="outline" onPress={() => openFeedbackFile({ kind: 'visit', id: r.visitId })} />
              </ActionRow>
            ) : null}
          </Card>
        ))
      )}
    </ScreenShell>
  );
}
