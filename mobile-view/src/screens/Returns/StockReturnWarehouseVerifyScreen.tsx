/**
 * Warehouse receipt of a stock return (V1.2 §9) — Warehouse Executive and Warehouse Manager.
 * Blind count: the warehouse sees school / DC / book details, Sent Qty and LR, never the BDE's
 * return qty. They enter what physically arrived (0..sentQty) per line and submit the receipt
 * (status → Received), or send the return back to the BDE (wrong LR / entries) while Submitted.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, Alert, Platform } from 'react-native';
import { colors } from '../../theme/colors';
import ScreenShell, { PageSection } from '../../ui/ScreenShell';
import { WebInput, WebButton, WebLabel, WebSelect } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState } from '../../ui/Kit';
import { apiService } from '../../services/api';
import { captureSubmitGps } from '../../services/location';
import { showAlert } from '../../utils/showAlert';
import { useAuth } from '../../context/AuthContext';
import { returnStatusLabel, returnStatusColor } from '../../utils/returnStatus';

/** Same list as web warehouse return screen ("Marked by students": written in, counted but not sellable). */
const CONDITION_OPTIONS = ['Sellable', 'Marked by students', 'Wrong Print', 'Damaged', 'Expired', 'Missing', 'Short received'];

type Line = {
  _id: string;
  product: string;
  class: string;
  level: string;
  subject: string;
  productCategory: string;
  specs: string;
  sentQty: number;
  receivedText: string;
  condition: string;
  batchLot: string;
  storageLocation: string;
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

export default function StockReturnWarehouseVerifyScreen({ navigation, route }: any) {
  const returnId = route?.params?.returnId as string;
  const { user } = useAuth();
  const role = String(user?.role || '').trim();
  const isWarehouseRole = role === 'Warehouse Manager' || role === 'Warehouse Executive';
  const detailUrl =
    role === 'Warehouse Manager'
      ? `/stock-returns/warehouse-manager/${returnId}`
      : role === 'Warehouse Executive'
        ? `/stock-returns/warehouse-executive/${returnId}`
        : `/stock-returns/${returnId}`;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'' | 'save' | 'submit' | 'sendback'>('');
  const [detail, setDetail] = useState<any>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [whRemarks, setWhRemarks] = useState('');
  const [showSendBack, setShowSendBack] = useState(false);
  const [sendBackReason, setSendBackReason] = useState('');

  const status = String(detail?.status || '');
  const editable = isWarehouseRole && status === 'Submitted';

  const load = useCallback(async () => {
    if (!returnId) return;
    setLoading(true);
    try {
      const data: any = await apiService.get(detailUrl);
      setDetail(data);
      setWhRemarks(data?.whReturnRemarks || '');
      const list = Array.isArray(data?.products) ? data.products : [];
      setLines(
        list.map((p: any, i: number) => ({
          _id: String(p._id || i),
          product: String(p.product || ''),
          class: String(p.class || ''),
          level: String(p.level || ''),
          subject: String(p.subject || ''),
          productCategory: String(p.productCategory || ''),
          specs: String(p.specs || ''),
          sentQty: Number(p.sentQty) || 0,
          receivedText: p.receivedRecorded || (p.receivedQty != null && Number(p.receivedQty) > 0) ? String(p.receivedQty ?? '') : '',
          condition: String(p.condition || ''),
          batchLot: String(p.batchLot || ''),
          storageLocation: String(p.storageLocation || ''),
        })),
      );
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to load return'));
    } finally {
      setLoading(false);
    }
  }, [returnId, detailUrl]);

  useEffect(() => {
    load();
  }, [load]);

  const patchLine = (id: string, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l._id === id ? { ...l, ...patch } : l)));

  const setReceived = (l: Line, text: string) => {
    const digits = text.replace(/[^0-9]/g, '');
    if (digits !== '' && Number(digits) > l.sentQty) {
      patchLine(l._id, { receivedText: String(l.sentQty) });
      return;
    }
    patchLine(l._id, { receivedText: digits });
  };

  const payload = (onlyFilled: boolean) => ({
    products: lines
      .filter((l) => !onlyFilled || l.receivedText !== '')
      .map((l) => ({
        _id: l._id,
        receivedQty: l.receivedText === '' ? undefined : Number(l.receivedText),
        condition: l.condition || undefined,
        batchLot: l.batchLot || undefined,
        storageLocation: l.storageLocation || undefined,
      })),
    whReturnRemarks: whRemarks,
  });

  const save = async () => {
    if (!editable) return;
    setBusy('save');
    try {
      await apiService.put(`/stock-returns/${detail._id}/warehouse-save`, payload(true));
      notify('Saved', 'Receipt progress saved.');
      await load();
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to save'));
    } finally {
      setBusy('');
    }
  };

  const submit = async () => {
    if (!editable) return;
    const missing = lines.find((l) => l.receivedText === '');
    if (missing) {
      notify('Received Qty required', `Enter the received quantity for ${missing.product || 'every line'} (0 if nothing arrived).`);
      return;
    }
    const over = lines.find((l) => Number(l.receivedText) > l.sentQty);
    if (over) {
      notify('Invalid quantity', `Received qty for ${over.product} cannot exceed Sent Qty (${over.sentQty}).`);
      return;
    }
    setBusy('submit');
    try {
      // GPS hit for this Submit (spec 3.3); a failed capture is sent as such and shown, never blocks.
      const { gps, warning: gpsWarning } = await captureSubmitGps();
      if (gpsWarning) showAlert('Location', gpsWarning);
      await apiService.put(`/stock-returns/${detail._id}/warehouse-verify`, { ...payload(false), gps });
      notify('Receipt submitted', 'The return is now with Admin for review.', () => navigation.goBack());
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to submit receipt'));
    } finally {
      setBusy('');
    }
  };

  const sendBack = async () => {
    if (!sendBackReason.trim()) {
      notify('Reason required', 'Enter why the return is being sent back to the BDE.');
      return;
    }
    setBusy('sendback');
    try {
      await apiService.put(`/stock-returns/${detail._id}/send-back`, { reason: sendBackReason.trim() });
      notify('Sent back', 'The return was sent back to the BDE.', () => navigation.goBack());
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to send back'));
    } finally {
      setBusy('');
    }
  };

  if (loading) {
    return <ScreenShell title="Stock Return Receipt" loading>{null}</ScreenShell>;
  }
  if (!detail) {
    return (
      <ScreenShell title="Stock Return Receipt">
        <EmptyState icon="↩️" title="Return not found" />
      </ScreenShell>
    );
  }

  const label = detail.statusLabel || returnStatusLabel(status);
  const totalSent = lines.reduce((s, l) => s + l.sentQty, 0);
  const totalReceived = lines.reduce((s, l) => s + (Number(l.receivedText) || 0), 0);

  return (
    <ScreenShell
      title="Stock Return Receipt"
      subtitle={editable ? 'Count the books that arrived' : 'Read-only'}
    >
      <Card>
        <CardTitle title={detail.returnId || `#${String(detail._id).slice(-6)}`} subtitle={detail.customerName || undefined} badge={label} />
        <View style={[styles.statusBar, { backgroundColor: returnStatusColor(status) }]} />
        <InfoRow label="School Code" value={detail.schoolCode || '-'} />
        <InfoRow label="DC No" value={dcCode(detail)} />
        <InfoRow label="LR No" value={detail.lrNumber || '-'} bold />
        <InfoRow label="LR Date" value={fmtDate(detail.lrDate)} />
        <InfoRow label="Return Date" value={fmtDate(detail.returnDate)} />
        <InfoRow label="Transport" value={detail.transport || '-'} />
        <InfoRow label="Zone" value={detail.zone || '-'} />
        <InfoRow label="Town" value={detail.town || '-'} />
        <InfoRow label="Contact" value={[detail.contactPerson, detail.contactMobile].filter(Boolean).join(' · ') || '-'} />
        <InfoRow label="BDE" value={detail.executiveName || '-'} />
        {detail.sentBackReason ? <InfoRow label="Sent back reason" value={detail.sentBackReason} /> : null}
      </Card>

      <PageSection title={`Books (${lines.length})`} description="Sent Qty is what went out on the DC. Enter what physically arrived.">
        {lines.length === 0 ? <EmptyState icon="📦" title="No lines on this return" /> : null}
        {lines.map((l) => (
          <Card key={l._id}>
            <CardTitle title={l.product || '-'} subtitle={[l.class && `Class ${l.class}`, l.level, l.productCategory].filter(Boolean).join(' · ') || undefined} />
            {l.subject || l.specs ? <InfoRow label="Details" value={[l.subject, l.specs].filter(Boolean).join(' · ')} /> : null}
            <InfoRow label="Sent Qty" value={String(l.sentQty)} bold />
            {editable ? (
              <>
                <WebLabel>{`Received Qty * (0 – ${l.sentQty})`}</WebLabel>
                <WebInput
                  value={l.receivedText}
                  onChangeText={(t) => setReceived(l, t)}
                  keyboardType="number-pad"
                  placeholder="0"
                />
                <WebSelect
                  label="Condition"
                  value={l.condition}
                  onValueChange={(v) => patchLine(l._id, { condition: v })}
                  placeholder="Select condition (optional)"
                  items={CONDITION_OPTIONS.map((c) => ({ label: c, value: c }))}
                />
                <WebLabel>Batch / Lot</WebLabel>
                <WebInput value={l.batchLot} onChangeText={(t) => patchLine(l._id, { batchLot: t })} placeholder="Optional" />
                <WebLabel>Storage Location</WebLabel>
                <WebInput
                  value={l.storageLocation}
                  onChangeText={(t) => patchLine(l._id, { storageLocation: t })}
                  placeholder="Optional"
                />
              </>
            ) : (
              <>
                <InfoRow label="Received Qty" value={l.receivedText === '' ? '-' : l.receivedText} bold />
                {l.condition ? <InfoRow label="Condition" value={l.condition} /> : null}
                {l.batchLot ? <InfoRow label="Batch / Lot" value={l.batchLot} /> : null}
                {l.storageLocation ? <InfoRow label="Location" value={l.storageLocation} /> : null}
              </>
            )}
          </Card>
        ))}
      </PageSection>

      <Card>
        <InfoRow label="Total Sent" value={String(totalSent)} bold />
        <InfoRow label="Total Received" value={String(totalReceived)} bold />
      </Card>

      {editable ? (
        <PageSection title="Warehouse remarks">
          <WebInput value={whRemarks} onChangeText={setWhRemarks} placeholder="Optional" multiline />
        </PageSection>
      ) : detail.whReturnRemarks ? (
        <Card>
          <InfoRow label="Warehouse remarks" value={detail.whReturnRemarks} />
        </Card>
      ) : null}

      {editable ? (
        <>
          <ActionRow>
            <WebButton title="Save" variant="outline" onPress={save} loading={busy === 'save'} disabled={!!busy} />
            <WebButton title="Submit Receipt" variant="success" onPress={submit} loading={busy === 'submit'} disabled={!!busy} />
          </ActionRow>
          <View style={{ height: 12 }} />
          {showSendBack ? (
            <Card>
              <Text style={styles.sendBackTitle}>Send back to BDE</Text>
              <WebLabel>Reason *</WebLabel>
              <WebInput
                value={sendBackReason}
                onChangeText={setSendBackReason}
                placeholder="e.g. LR number does not match the parcel"
                multiline
              />
              <ActionRow>
                <WebButton title="Cancel" variant="outline" onPress={() => setShowSendBack(false)} disabled={!!busy} />
                <WebButton title="Send Back" variant="destructive" onPress={sendBack} loading={busy === 'sendback'} disabled={!!busy} />
              </ActionRow>
            </Card>
          ) : (
            <WebButton title="Send back to BDE" variant="destructive" onPress={() => setShowSendBack(true)} />
          )}
        </>
      ) : null}
      <View style={{ height: 24 }} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  statusBar: { height: 3, borderRadius: 2, marginVertical: 6 },
  sendBackTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 8 },
});
