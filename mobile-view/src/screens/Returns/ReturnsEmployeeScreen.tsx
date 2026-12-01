/**
 * Stock returns list (V1.2 §9).
 * - ReturnsExecutive route / BDE: own returns (GET /stock-returns/executive/mine?status=).
 *   Draft / Sent Back → edit (StockReturnAdd with returnId); others → read-only detail.
 * - ReturnsEmployee route for Admin: all BDE returns (GET /stock-returns/executive/list?status=);
 *   tap → reconciliation screen.
 */
import React, { useState, useCallback, useMemo } from 'react';
import { View, Alert, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiService } from '../../services/api';
import ScreenShell from '../../ui/ScreenShell';
import { WebInput, WebButton } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, ChipRow } from '../../ui/Kit';
import MessageBanner from '../../components/MessageBanner';
import { useAuth } from '../../context/AuthContext';
import { getRoleFlags } from '../../utils/roles';
import { printReturnSlip } from '../../lib/returnSlip';
import { RETURN_STATUS_FILTERS, returnStatusLabel, returnStatusColor } from '../../utils/returnStatus';

const ALL = '__all';
const EDITABLE = ['Draft', 'Sent Back'];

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

function sumField(r: any, key: string, field: string): number {
  if (r?.totals?.[key] != null) return Number(r.totals[key]) || 0;
  return (Array.isArray(r?.products) ? r.products : []).reduce((s: number, p: any) => s + (Number(p[field]) || 0), 0);
}

function printSlip(ret: any) {
  printReturnSlip({
    returnId: ret.returnId,
    saleId: dcCode(ret),
    returnType: ret.returnType,
    status: ret.statusLabel || returnStatusLabel(ret.status),
    executiveName: ret.executiveName,
    customerName: ret.customerName,
    schoolCode: ret.schoolCode,
    returnDate: ret.returnDate,
    lrNumber: ret.lrNumber,
    transport: ret.transport,
    products: (Array.isArray(ret.products) ? ret.products : []).map((p: any) => ({
      product: p.product,
      class: p.class,
      productCategory: p.productCategory,
      level: p.level,
      subject: p.subject,
      specs: p.specs,
      soldQty: p.sentQty,
      returnQty: p.returnQty,
      reason: p.reason,
      remarks: p.remarks,
    })),
  }).catch((e: any) => Alert.alert('Print', e?.message || 'Could not create the return slip'));
}

export default function ReturnsEmployeeScreen({ navigation, route }: any) {
  const { user } = useAuth();
  const { isAdmin } = getRoleFlags(user);
  const adminView = isAdmin && route?.name !== 'ReturnsExecutive';

  const [status, setStatus] = useState<string>(ALL);
  const [returns, setReturns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!user?._id) return;
    try {
      setLoading(true);
      const base = adminView ? '/stock-returns/executive/list' : '/stock-returns/executive/mine';
      const qs = status !== ALL ? `?status=${encodeURIComponent(status)}` : '';
      const res = await apiService.get(`${base}${qs}`);
      setReturns(Array.isArray(res) ? res : res?.data || []);
    } catch (e: any) {
      const m = errMsg(e, 'Failed to load returns');
      if (Platform.OS === 'web') setBanner({ type: 'error', message: m });
      else Alert.alert('Error', m);
      setReturns([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?._id, adminView, status]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return returns;
    return returns.filter((r) => {
      const text = [r.returnId, r.customerName, r.schoolCode, dcCode(r), r.lrNumber, r.executiveName, r.statusLabel || returnStatusLabel(r.status)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [returns, query]);

  const openReturn = (r: any) => {
    if (adminView) {
      navigation.navigate('StockReturnWarehouseManagerReview', { returnId: r._id });
      return;
    }
    // Draft / Sent Back open the edit form; other statuses open the same screen read-only.
    navigation.navigate('StockReturnAdd', { returnId: r._id });
  };

  return (
    <ScreenShell
      title={adminView ? 'Employee Stock Returns' : 'Stock Returns'}
      subtitle={adminView ? 'All BDE returns' : 'Return books from a completed DC'}
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        loadData();
      }}
    >
      {banner ? <MessageBanner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} /> : null}

      {!adminView ? (
        <>
          <WebButton title="+ Add Return" onPress={() => navigation.navigate('StockReturnAdd')} />
          <View style={{ height: 12 }} />
        </>
      ) : null}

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
          const editable = !adminView && EDITABLE.includes(String(r.status));
          return (
            <Card key={r._id} onPress={() => openReturn(r)}>
              <CardTitle title={r.returnId || `#${String(r._id).slice(-6)}`} subtitle={r.customerName || undefined} badge={label} />
              <InfoRow label="Status" value={label} bold />
              <InfoRow label="School Code" value={r.schoolCode || '-'} />
              <InfoRow label="DC No" value={dcCode(r)} />
              <InfoRow label="LR No" value={r.lrNumber || '-'} />
              <InfoRow label="Return Date" value={fmtDate(r.returnDate)} />
              {adminView ? <InfoRow label="BDE" value={r.executiveName || '-'} /> : null}
              <InfoRow label="Sent Qty" value={String(sumField(r, 'totalSentQty', 'sentQty'))} />
              <InfoRow label="Return Qty" value={String(sumField(r, 'totalReturnQty', 'returnQty'))} bold />
              {r.status === 'Sent Back' && r.sentBackReason ? <InfoRow label="Sent back reason" value={r.sentBackReason} /> : null}
              <View style={{ height: 3, backgroundColor: returnStatusColor(r.status), borderRadius: 2, marginTop: 6 }} />
              <ActionRow>
                <WebButton title={editable ? 'Edit' : 'View'} variant={editable ? 'primary' : 'outline'} onPress={() => openReturn(r)} />
                {r.status !== 'Draft' ? <WebButton title="Print" variant="outline" onPress={() => printSlip(r)} /> : null}
              </ActionRow>
            </Card>
          );
        })
      )}
    </ScreenShell>
  );
}
