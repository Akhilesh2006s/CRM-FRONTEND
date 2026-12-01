import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, EmptyState, SectionTitle } from '../../ui/Kit';
import { WebLabel, WebInput, WebButton, WebSelect } from '../../ui/WebPrimitives';
import { apiService } from '../../services/api';

type Coordinator = { _id: string; name: string; empCode?: string; role: string; zones: string[] };
type HistoryRow = { at: string; zone: string; from: string; to: string; by: string; note: string };

/**
 * V1.2 §12.2 Move Zone (Admin / Super Admin; same as web). The zone's BDEs and Zonal Managers follow,
 * BDE-to-trainer links stay with the BDEs, and past records are not changed.
 */
export default function MoveZoneScreen() {
  const [coordinators, setCoordinators] = useState<Coordinator[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromId, setFromId] = useState('');
  const [zone, setZone] = useState('');
  const [toId, setToId] = useState('');
  const [note, setNote] = useState('');
  const [moving, setMoving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [overview, hist] = await Promise.all([
        apiService.get('/coordinator-zones/overview'),
        apiService.get('/coordinator-zones/history').catch(() => []),
      ]);
      setCoordinators(overview?.coordinators || []);
      setHistory(Array.isArray(hist) ? hist : []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load Coordinators');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const from = useMemo(() => coordinators.find((c) => c._id === fromId), [coordinators, fromId]);

  const doMove = async () => {
    setMoving(true);
    try {
      const res = await apiService.post('/coordinator-zones/move', { zone, fromCoordinatorId: fromId, toCoordinatorId: toId, note });
      Alert.alert('Zone moved', res?.message || 'Zone moved');
      setZone('');
      setNote('');
      load();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not move the zone');
    } finally {
      setMoving(false);
    }
  };

  const move = () => {
    if (!fromId || !zone || !toId) {
      Alert.alert('Move Zone', 'Choose the zone, the Coordinator it moves from and the one it moves to.');
      return;
    }
    const to = coordinators.find((c) => c._id === toId);
    Alert.alert(
      'Move Zone',
      `Move zone ${zone} from ${from?.name} to ${to?.name}? Its BDEs and Zonal Managers move too. Past records are not changed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move Zone', onPress: doMove },
      ]
    );
  };

  const coordinatorItems = coordinators.map((c) => ({ label: `${c.name} (${c.role})`, value: c._id }));

  return (
    <ScreenShell
      title="Move Zone"
      subtitle="Move a zone from one Coordinator to another. BDE-to-trainer links stay with the BDEs; past records are not changed."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <Card>
        <WebSelect
          label="From Coordinator"
          value={fromId}
          placeholder="Choose…"
          onValueChange={(v) => {
            setFromId(v);
            setZone('');
          }}
          items={coordinatorItems}
        />
        <WebSelect
          label="Zone"
          value={zone}
          placeholder="Choose…"
          disabled={!from}
          onValueChange={setZone}
          items={(from?.zones || []).map((z) => ({ label: z, value: z }))}
        />
        <WebSelect
          label="To Coordinator"
          value={toId}
          placeholder="Choose…"
          onValueChange={setToId}
          items={coordinatorItems.filter((c) => c.value !== fromId)}
        />
        <WebLabel>Note (optional)</WebLabel>
        <WebInput value={note} onChangeText={setNote} placeholder="Reason for the move" />
        <WebButton title={moving ? 'Moving…' : 'Move Zone'} onPress={move} loading={moving} disabled={loading} />
      </Card>
      <SectionTitle>Coordinators and their zones</SectionTitle>
      {coordinators.map((c) => (
        <Card key={c._id}>
          <CardTitle title={c.name} subtitle={c.role} />
          <InfoRow label="Zones" value={c.zones.join(', ') || '—'} />
        </Card>
      ))}
      <SectionTitle>Zone moves</SectionTitle>
      {history.length === 0 ? (
        <EmptyState icon="🗺️" title="No zone moves yet." />
      ) : (
        history.map((h, i) => (
          <Card key={`${h.at}-${i}`}>
            <CardTitle title={h.zone} subtitle={new Date(h.at).toLocaleString('en-IN')} />
            <InfoRow label="From → To" value={`${h.from} → ${h.to}`} />
            <InfoRow label="By" value={h.by} />
            <InfoRow label="Details" value={h.note || undefined} />
          </Card>
        ))
      )}
    </ScreenShell>
  );
}
