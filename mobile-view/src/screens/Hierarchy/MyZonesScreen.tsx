import React, { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, EmptyState } from '../../ui/Kit';
import { apiService } from '../../services/api';

type ZoneRow = { zone: string; bdeCount: number; zonalManagers: { _id: string; name: string }[] };

/** V1.2 §12.1: a Coordinator sees the zones Admin assigned to them (same as web My Zones). */
export default function MyZonesScreen() {
  const [zones, setZones] = useState<ZoneRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await apiService.get('/coordinator-zones/mine');
      setZones(data?.zones || []);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to load zones');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <ScreenShell
      title="My Zones"
      subtitle="Zones assigned to you by Admin."
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      {zones.length === 0 ? (
        <EmptyState icon="🗺️" title="No zones are assigned to you yet." message="Ask Admin to assign your zones." />
      ) : (
        zones.map((z) => (
          <Card key={z.zone}>
            <CardTitle title={z.zone} />
            <InfoRow label="BDEs" value={String(z.bdeCount)} />
            <InfoRow label="Zonal Manager" value={z.zonalManagers.map((m) => m.name).join(', ') || '—'} />
          </Card>
        ))
      )}
    </ScreenShell>
  );
}
