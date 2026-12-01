/**
 * Warehouse returns list (V1.2 §9) — shared by Warehouse Executive and Warehouse Manager.
 * Blind view: the BDE's return qty is never shown here (the server strips it too);
 * the warehouse counts what physically arrived on the Verify screen.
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
import { useAuth } from '../../context/AuthContext';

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

function totalSent(r: any) {
  if (r?.totals?.totalSentQty != null) return r.totals.totalSentQty;
  return (Array.isArray(r?.products) ? r.products : []).reduce((s: number, p: any) => s + (Number(p.sentQty) || 0), 0);
}

function totalReceived(r: any) {
  if (r?.totals?.totalReceivedQty != null) return r.totals.totalReceivedQty;
  const list = Array.isArray(r?.products) ? r.products : [];
  if (!list.some((p: any) => p.receivedRecorded || p.receivedQty != null)) return null;
  return list.reduce((s: number, p: any) => s + (Number(p.receivedQty) || 0), 0);
}

const ALL = '__all';

export default function ReturnsWarehouseExecutiveScreen({ navigation }: any) {
  const { user } = useAuth();
  const isManager = String(user?.role || '').trim() === 'Warehouse Manager';
  const base = isManager ? '/stock-returns/warehouse-manager' : '/stock-returns/warehouse-executive';

  const [status, setStatus] = useState<string>('Submitted');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const qs = status && status !== ALL ? `?status=${encodeURIComponent(status)}` : '';
      const res = await apiService.get(`${base}/list${qs}`);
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
  }, [base, status]);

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

  return (
    <ScreenShell
      title="Stock Returns"
      subtitle="Count what arrived and record the received quantity"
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
        placeholder="Search school, DC, LR no, return ID…"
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
          const received = totalReceived(r);
          return (
            <Card key={r._id} onPress={() => navigation.navigate('StockReturnWarehouseVerify', { returnId: r._id })}>
              <CardTitle title={r.returnId || `#${String(r._id).slice(-6)}`} subtitle={r.customerName || undefined} badge={label} />
              <InfoRow label="Status" value={label} bold />
              <InfoRow label="School Code" value={r.schoolCode || '-'} />
              <InfoRow label="DC No" value={dcCode(r)} />
              <InfoRow label="LR No" value={r.lrNumber || '-'} />
              <InfoRow label="LR Date" value={fmtDate(r.lrDate)} />
              <InfoRow label="BDE" value={r.executiveName || '-'} />
              <InfoRow label="Sent Qty" value={String(totalSent(r))} />
              {received != null ? <InfoRow label="Received Qty" value={String(received)} /> : null}
              <View style={{ height: 3, backgroundColor: returnStatusColor(r.status), borderRadius: 2, marginTop: 6 }} />
              <ActionRow>
                <WebButton
                  title={r.status === 'Submitted' ? 'Record Receipt' : 'View'}
                  variant={r.status === 'Submitted' ? 'primary' : 'outline'}
                  onPress={() => navigation.navigate('StockReturnWarehouseVerify', { returnId: r._id })}
                />
              </ActionRow>
            </Card>
          );
        })
      )}
    </ScreenShell>
  );
}
