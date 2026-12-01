/**
 * Returns Reconciliation list (V1.2 §9) — Admin / Super Admin.
 * Default filter "Received" (awaiting admin review). Tap → reconciliation screen.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, Platform, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenShell from '../../ui/ScreenShell';
import { WebInput, WebButton } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, ChipRow } from '../../ui/Kit';
import MessageBanner from '../../components/MessageBanner';
import { apiService } from '../../services/api';
import { RETURN_STATUS_FILTERS, returnStatusLabel, returnStatusColor } from '../../utils/returnStatus';

function errMsg(e: any, fallback: string) {
  return e?.response?.data?.message || e?.message || fallback;
}

function fmtDate(v?: string) {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function dcCode(r: any) {
  const dc = r?.dcId;
  if (dc && typeof dc === 'object') return dc.dc_code || dc.dcCode || '-';
  return r?.saleId || '-';
}

function total(r: any, key: string, field: string): number | null {
  if (r?.totals?.[key] != null) return Number(r.totals[key]);
  const list = Array.isArray(r?.products) ? r.products : [];
  if (!list.length || !list.some((p: any) => p[field] != null)) return null;
  return list.reduce((s: number, p: any) => s + (Number(p[field]) || 0), 0);
}

const ALL = '__all';

export default function ReturnsAdminScreen({ navigation }: any) {
  const [status, setStatus] = useState<string>('Received');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const qs = status && status !== ALL ? `?status=${encodeURIComponent(status)}` : '';
      const res = await apiService.get(`/stock-returns/admin/list${qs}`);
      setRows(Array.isArray(res) ? res : res?.data || []);
    } catch (e: any) {
      const m = errMsg(e, 'Failed to load returns');
      if (Platform.OS === 'web') setBanner({ type: 'error', message: m });
      else Alert.alert('Error', m);
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [status]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return rows;
    return rows.filter((r) => {
      const text = [r.returnId, r.customerName, r.schoolCode, dcCode(r), r.lrNumber, r.executiveName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [rows, query]);

  const open = (r: any) => navigation.navigate('StockReturnWarehouseManagerReview', { returnId: r._id });

  return (
    <ScreenShell
      title="Returns Reconciliation"
      subtitle="Compare BDE and warehouse counts, record damage and complete"
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      {banner ? <MessageBanner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} /> : null}
      <ChipRow
        items={[{ key: ALL, label: 'All' }, ...RETURN_STATUS_FILTERS.map((f) => ({ key: f.value, label: f.label }))]}
        value={status}
        onChange={setStatus}
      />
      <View style={{ height: 8 }} />
      <WebInput
        placeholder="Search school, DC, LR no, BDE, return ID…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View style={{ height: 8 }} />

      {visible.length === 0 && !loading ? (
        <EmptyState icon="↩️" title="No returns found" />
      ) : (
        visible.map((r) => {
          const label = r.statusLabel || returnStatusLabel(r.status);
          const sent = total(r, 'totalSentQty', 'sentQty');
          const ret = total(r, 'totalReturnQty', 'returnQty');
          const rec = total(r, 'totalReceivedQty', 'receivedQty');
          const disc = r?.totals?.totalDiscrepancyQty != null ? Number(r.totals.totalDiscrepancyQty) : ret != null && rec != null ? ret - rec : null;
          return (
            <Card key={r._id} onPress={() => open(r)}>
              <CardTitle title={r.returnId || `#${String(r._id).slice(-6)}`} subtitle={r.customerName || undefined} badge={label} />
              <InfoRow label="Status" value={label} bold />
              <InfoRow label="School Code" value={r.schoolCode || '-'} />
              <InfoRow label="DC No" value={dcCode(r)} />
              <InfoRow label="LR No" value={r.lrNumber || '-'} />
              <InfoRow label="Return Date" value={fmtDate(r.returnDate)} />
              <InfoRow label="BDE" value={r.executiveName || '-'} />
              {sent != null ? <InfoRow label="Sent Qty" value={String(sent)} /> : null}
              {ret != null ? <InfoRow label="BDE Return Qty" value={String(ret)} /> : null}
              {rec != null ? <InfoRow label="Received Qty" value={String(rec)} /> : null}
              {disc != null && rec != null ? <InfoRow label="Discrepancy" value={String(disc)} /> : null}
              <View style={{ height: 3, backgroundColor: returnStatusColor(r.status), borderRadius: 2, marginTop: 6 }} />
              <ActionRow>
                <WebButton
                  title={r.status === 'Received' ? 'Reconcile' : r.status === 'Reconciling' ? 'Resume' : 'View'}
                  variant={r.status === 'Received' || r.status === 'Reconciling' ? 'primary' : 'outline'}
                  onPress={() => open(r)}
                />
              </ActionRow>
            </Card>
          );
        })
      )}
    </ScreenShell>
  );
}
