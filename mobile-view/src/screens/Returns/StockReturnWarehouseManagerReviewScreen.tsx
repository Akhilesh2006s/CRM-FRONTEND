/**
 * Admin reconciliation of a stock return (V1.2 §9) — Admin / Super Admin.
 * (Route name kept as StockReturnWarehouseManagerReview; the old Warehouse Manager
 * approve / partial / reject step is gone — the server returns 410 for it.)
 *
 * Per line: Sent, BDE Return, Received (warehouse count), Discrepancy (BDE − received),
 * Damaged (admin input, 0..received), Usable (received − damaged), Billable (sent − BDE return).
 * Complete adds usable stock and credits the school. Admin may send back to the BDE
 * (Submitted / Received) or back to the warehouse for a recount (Received).
 * Warehouse roles are never shown these quantities: they get the blind receipt screen.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert, Platform, Switch } from 'react-native';
import { colors } from '../../theme/colors';
import ScreenShell, { PageSection } from '../../ui/ScreenShell';
import { WebInput, WebButton, WebLabel } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, ChipRow } from '../../ui/Kit';
import { apiService } from '../../services/api';
import { captureSubmitGps } from '../../services/location';
import { showAlert } from '../../utils/showAlert';
import { useAuth } from '../../context/AuthContext';
import { returnStatusLabel, returnStatusColor } from '../../utils/returnStatus';
import StockReturnWarehouseVerifyScreen from './StockReturnWarehouseVerifyScreen';

type Line = {
  _id: string;
  product: string;
  class: string;
  level: string;
  subject: string;
  productCategory: string;
  specs: string;
  sentQty: number;
  returnQty: number;
  receivedQty: number;
  receivedRecorded: boolean;
  damagedText: string;
  storedUsable: number | null;
  storedBillable: number | null;
  creditQty: number | null;
};

function errMsg(e: any, fallback: string) {
  return e?.response?.data?.message || e?.message || fallback;
}

function notify(title: string, message: string, onOk?: () => void) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(`${title}\n\n${message}`);
    onOk?.();
    return;
  }
  Alert.alert(title, message, [{ text: 'OK', onPress: onOk }]);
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

function num(v: any): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export default function StockReturnWarehouseManagerReviewScreen(props: any) {
  const { user } = useAuth();
  const role = String(user?.role || '').trim();
  if (role === 'Warehouse Manager' || role === 'Warehouse Executive') {
    // Blind view only — never render BDE return / discrepancy for the warehouse.
    return <StockReturnWarehouseVerifyScreen {...props} />;
  }
  return <AdminReconcile {...props} />;
}

function AdminReconcile({ navigation, route }: any) {
  const returnId = route?.params?.returnId as string;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'' | 'complete' | 'resume' | 'sendback'>('');
  const [detail, setDetail] = useState<any>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [noDamage, setNoDamage] = useState(false);
  const [adminRemarks, setAdminRemarks] = useState('');
  const [sendBackTo, setSendBackTo] = useState<'' | 'bde' | 'warehouse'>('');
  const [sendBackReason, setSendBackReason] = useState('');

  const status = String(detail?.status || '');
  const editable = status === 'Received';
  const canSendBackBde = status === 'Submitted' || status === 'Received';
  const canSendBackWarehouse = status === 'Received';

  const load = useCallback(async () => {
    if (!returnId) return;
    setLoading(true);
    try {
      const data: any = await apiService.get(`/stock-returns/admin/${returnId}`);
      setDetail(data);
      setAdminRemarks(data?.adminRemarks || '');
      const list = Array.isArray(data?.products) ? data.products : [];
      setLines(
        list.map((p: any, i: number) => {
          const dmg = num(p.damagedQty);
          return {
            _id: String(p._id || i),
            product: String(p.product || ''),
            class: String(p.class || ''),
            level: String(p.level || ''),
            subject: String(p.subject || ''),
            productCategory: String(p.productCategory || ''),
            specs: String(p.specs || ''),
            sentQty: Number(p.sentQty) || 0,
            returnQty: Number(p.returnQty) || 0,
            receivedQty: Number(p.receivedQty) || 0,
            receivedRecorded: !!p.receivedRecorded || p.receivedQty != null,
            damagedText: dmg != null && dmg > 0 ? String(dmg) : '',
            storedUsable: num(p.usableQty),
            storedBillable: num(p.billableQty),
            creditQty: num(p.creditQty),
          };
        }),
      );
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to load return'));
    } finally {
      setLoading(false);
    }
  }, [returnId]);

  useEffect(() => {
    load();
  }, [load]);

  const setDamaged = (l: Line, text: string) => {
    const digits = text.replace(/[^0-9]/g, '');
    const capped = digits !== '' && Number(digits) > l.receivedQty ? String(l.receivedQty) : digits;
    setLines((prev) => prev.map((x) => (x._id === l._id ? { ...x, damagedText: capped } : x)));
  };

  const damagedOf = (l: Line) => (noDamage ? 0 : Number(l.damagedText) || 0);
  const usableOf = (l: Line) => (editable ? Math.max(0, l.receivedQty - damagedOf(l)) : l.storedUsable ?? Math.max(0, l.receivedQty - damagedOf(l)));
  const billableOf = (l: Line) => l.storedBillable ?? Math.max(0, l.sentQty - l.returnQty);
  const discrepancyOf = (l: Line) => l.returnQty - l.receivedQty;

  const complete = async () => {
    if (!editable) return;
    const totalDamaged = lines.reduce((s, l) => s + damagedOf(l), 0);
    if (!noDamage && totalDamaged === 0) {
      notify('Damaged qty', 'Enter the damaged quantity on the affected lines, or switch on "No damage".');
      return;
    }
    setBusy('complete');
    try {
      // GPS hit for this Submit (spec 3.3); a failed capture is sent as such and shown, never blocks.
      const { gps, warning: gpsWarning } = await captureSubmitGps();
      if (gpsWarning) showAlert('Location', gpsWarning);
      await apiService.put(`/stock-returns/${detail._id}/admin-reconcile`, {
        gps,
        products: lines.map((l) => ({ _id: l._id, damagedQty: damagedOf(l) })),
        confirmNoDamage: noDamage,
        adminRemarks: adminRemarks.trim() || undefined,
      });
      notify('Completed', 'Usable stock was added and the school was credited.', () => load());
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to complete the return'));
    } finally {
      setBusy('');
    }
  };

  const resume = async () => {
    setBusy('resume');
    try {
      await apiService.put(`/stock-returns/${detail._id}/admin-reconcile`, {});
      notify('Completed', 'Reconciliation resumed and completed.', () => load());
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to resume reconciliation'));
    } finally {
      setBusy('');
    }
  };

  const sendBack = async () => {
    if (!sendBackTo) return;
    if (!sendBackReason.trim()) {
      notify('Reason required', 'Enter the reason for sending this return back.');
      return;
    }
    setBusy('sendback');
    try {
      await apiService.put(`/stock-returns/${detail._id}/send-back`, { reason: sendBackReason.trim(), to: sendBackTo });
      notify('Sent back', sendBackTo === 'bde' ? 'The return was sent back to the BDE.' : 'The return was sent back to the warehouse for a recount.', () =>
        navigation.goBack(),
      );
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to send back'));
    } finally {
      setBusy('');
    }
  };

  if (loading) {
    return <ScreenShell title="Returns Reconciliation" loading>{null}</ScreenShell>;
  }
  if (!detail) {
    return (
      <ScreenShell title="Returns Reconciliation">
        <EmptyState icon="↩️" title="Return not found" />
      </ScreenShell>
    );
  }

  const label = detail.statusLabel || returnStatusLabel(status);
  const t = {
    sent: lines.reduce((s, l) => s + l.sentQty, 0),
    ret: lines.reduce((s, l) => s + l.returnQty, 0),
    rec: lines.reduce((s, l) => s + l.receivedQty, 0),
    disc: lines.reduce((s, l) => s + discrepancyOf(l), 0),
    dmg: lines.reduce((s, l) => s + damagedOf(l), 0),
    usable: lines.reduce((s, l) => s + usableOf(l), 0),
    billable: lines.reduce((s, l) => s + billableOf(l), 0),
  };

  return (
    <ScreenShell title="Returns Reconciliation" subtitle={editable ? 'Enter damaged qty and complete' : label}>
      <Card>
        <CardTitle title={detail.returnId || `#${String(detail._id).slice(-6)}`} subtitle={detail.customerName || undefined} badge={label} />
        <View style={[styles.statusBar, { backgroundColor: returnStatusColor(status) }]} />
        <InfoRow label="School Code" value={detail.schoolCode || '-'} />
        <InfoRow label="DC No" value={dcCode(detail)} />
        <InfoRow label="LR No" value={detail.lrNumber || '-'} />
        <InfoRow label="LR Date" value={fmtDate(detail.lrDate)} />
        <InfoRow label="Return Date" value={fmtDate(detail.returnDate)} />
        <InfoRow label="BDE" value={detail.executiveName || '-'} />
        {detail.whReturnRemarks ? <InfoRow label="Warehouse remarks" value={detail.whReturnRemarks} /> : null}
        {detail.sentBackReason ? <InfoRow label="Sent back reason" value={detail.sentBackReason} /> : null}
      </Card>

      {status === 'Submitted' ? (
        <Card>
          <Text style={styles.note}>Waiting for the warehouse to record the received quantities.</Text>
        </Card>
      ) : null}

      <PageSection title={`Lines (${lines.length})`}>
        {lines.length === 0 ? <EmptyState icon="📦" title="No lines on this return" /> : null}
        {lines.map((l) => {
          const disc = discrepancyOf(l);
          return (
            <Card key={l._id}>
              <CardTitle title={l.product || '-'} subtitle={[l.class && `Class ${l.class}`, l.level, l.productCategory].filter(Boolean).join(' · ') || undefined} />
              {l.subject || l.specs ? <InfoRow label="Details" value={[l.subject, l.specs].filter(Boolean).join(' · ')} /> : null}
              <InfoRow label="Sent" value={String(l.sentQty)} />
              <InfoRow label="BDE Return" value={String(l.returnQty)} />
              <InfoRow label="Received" value={l.receivedRecorded ? String(l.receivedQty) : '-'} />
              {l.receivedRecorded ? (
                <InfoRow
                  label="Discrepancy"
                  value={<Text style={[styles.val, disc !== 0 && styles.warn]}>{String(disc)}</Text>}
                />
              ) : null}
              {editable && !noDamage ? (
                <>
                  <WebLabel>{`Damaged (0 – ${l.receivedQty})`}</WebLabel>
                  <WebInput value={l.damagedText} onChangeText={(v) => setDamaged(l, v)} keyboardType="number-pad" placeholder="0" />
                </>
              ) : (
                <InfoRow label="Damaged" value={String(damagedOf(l))} />
              )}
              <InfoRow label="Usable" value={String(usableOf(l))} bold />
              <InfoRow label="Billable" value={String(billableOf(l))} bold />
              {l.creditQty != null ? <InfoRow label="Credited" value={String(l.creditQty)} /> : null}
            </Card>
          );
        })}
      </PageSection>

      <Card>
        <CardTitle title="Totals" />
        <InfoRow label="Sent" value={String(t.sent)} />
        <InfoRow label="BDE Return" value={String(t.ret)} />
        <InfoRow label="Received" value={String(t.rec)} />
        <InfoRow label="Discrepancy" value={<Text style={[styles.val, t.disc !== 0 && styles.warn]}>{String(t.disc)}</Text>} />
        <InfoRow label="Damaged" value={String(t.dmg)} />
        <InfoRow label="Usable" value={String(t.usable)} bold />
        <InfoRow label="Billable" value={String(t.billable)} bold />
      </Card>

      {editable ? (
        <Card>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>No damage</Text>
            <Switch value={noDamage} onValueChange={setNoDamage} />
          </View>
          <WebLabel>Admin remarks</WebLabel>
          <WebInput value={adminRemarks} onChangeText={setAdminRemarks} placeholder="Optional" multiline />
          <ActionRow>
            <WebButton title="Complete" variant="success" onPress={complete} loading={busy === 'complete'} disabled={!!busy} />
          </ActionRow>
        </Card>
      ) : null}

      {status === 'Reconciling' ? (
        <Card>
          <Text style={styles.note}>Reconciliation was interrupted. Resume to finish adding stock and crediting the school.</Text>
          <ActionRow>
            <WebButton title="Resume" onPress={resume} loading={busy === 'resume'} disabled={!!busy} />
          </ActionRow>
        </Card>
      ) : null}

      {!editable && detail.adminRemarks ? (
        <Card>
          <InfoRow label="Admin remarks" value={detail.adminRemarks} />
        </Card>
      ) : null}

      {canSendBackBde || canSendBackWarehouse ? (
        <PageSection title="Send back">
          <ChipRow
            items={[
              ...(canSendBackBde ? [{ key: 'bde', label: 'To BDE' }] : []),
              ...(canSendBackWarehouse ? [{ key: 'warehouse', label: 'To warehouse (recount)' }] : []),
            ]}
            value={sendBackTo}
            onChange={(k) => setSendBackTo(k as 'bde' | 'warehouse')}
          />
          {sendBackTo ? (
            <>
              <WebLabel>Reason *</WebLabel>
              <WebInput value={sendBackReason} onChangeText={setSendBackReason} placeholder="Reason" multiline />
              <ActionRow>
                <WebButton title="Cancel" variant="outline" onPress={() => setSendBackTo('')} disabled={!!busy} />
                <WebButton title="Send Back" variant="destructive" onPress={sendBack} loading={busy === 'sendback'} disabled={!!busy} />
              </ActionRow>
            </>
          ) : null}
        </PageSection>
      ) : null}
      <View style={{ height: 24 }} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  statusBar: { height: 3, borderRadius: 2, marginVertical: 6 },
  note: { fontSize: 13, color: colors.textSecondary },
  val: { fontSize: 14, color: colors.textPrimary },
  warn: { color: colors.error, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  switchLabel: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
});
