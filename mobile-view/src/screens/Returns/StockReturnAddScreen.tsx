/**
 * BDE stock return — create / edit (V1.2 §9).
 * A return is built from an existing completed DC: pick the DC (GET /stock-returns/dc-sources),
 * rows come from the server (GET /stock-returns/dc-source/:dcId) with the DC's Sent Qty (read-only).
 * The BDE enters Return Qty per row (whole numbers, ≤ max) and the LR number, then submits.
 * Draft / Sent Back returns are edited here; any other status opens read-only.
 * Route params: returnId (edit / view), dcId, orderId, schoolCode (preselect a DC).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../../theme/colors';
import { apiService, getApiUrl } from '../../services/api';
import { captureSubmitGps } from '../../services/location';
import { showAlert } from '../../utils/showAlert';
import ScreenShell, { PageSection } from '../../ui/ScreenShell';
import { WebInput, WebSelect, WebButton, WebLabel } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState } from '../../ui/Kit';
import PickDateField from '../../ui/DateField';
import { printReturnSlip } from '../../lib/returnSlip';
import { returnStatusLabel, returnStatusColor } from '../../utils/returnStatus';

/** Same lists as the web BDE return form. */
const RETURN_TYPES = ['Damaged', 'Expired', 'Wrong Print', 'Excess', 'Wrong item', 'Replacement'];
const RETURN_REASONS = ['Damaged', 'Expired', 'Wrong Print', 'Excess', 'Wrong item', 'Replacement', 'Customer request', 'Quality issue', 'Other'];
const EDITABLE_STATUSES = ['Draft', 'Sent Back'];

type DcSource = {
  dcId: string;
  dcCode?: string;
  dcOrderId?: string;
  schoolName?: string;
  schoolCode?: string;
  zone?: string;
  completedAt?: string;
  lrNo?: string;
  totalSentQty?: number;
  /** DC not completed yet, listed because of an active pre-DC exception for returns (DC-04). */
  viaPreDcException?: boolean;
};

type Row = {
  dcLineKey: string;
  product: string;
  class: string;
  level: string;
  subject: string;
  productCategory: string;
  specs: string;
  term: string;
  sentQty: number;
  alreadyReturnedQty: number;
  maxReturnQty: number;
  returnText: string;
  reason: string;
  remarks: string;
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

function toYmd(v?: string) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function idOf(v: any): string {
  if (!v) return '';
  if (typeof v === 'object') return String(v._id || v.id || '');
  return String(v);
}

function resolvePhotoUrl(url: string) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  const base = getApiUrl().replace(/\/$/, '');
  return url.startsWith('/') ? `${base}${url}` : `${base}/${url}`;
}

/** Fallback line match when a saved return line has no dcLineKey. */
function lineSig(p: any) {
  return [p.product, p.class, p.level, p.subject, p.productCategory, p.specs]
    .map((x) => String(x ?? '').trim().toLowerCase())
    .join('|');
}

export default function StockReturnAddScreen({ navigation, route }: any) {
  const params = route?.params || {};
  const returnIdParam = params.returnId as string | undefined;
  const presetDcId = String(params.dcId || '').trim();
  const presetOrderId = String(params.orderId || '').trim();
  const presetSchoolCode = String(params.schoolCode || '').trim();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('');
  const [existing, setExisting] = useState<any>(null);
  const [returnDocId, setReturnDocId] = useState<string>('');
  // V1.2: one requestId per new return; a double tap / retry never creates a second return.
  const requestIdRef = useRef(`ret-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

  const [sources, setSources] = useState<DcSource[]>([]);
  const [sourcesError, setSourcesError] = useState('');
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  const [dcId, setDcId] = useState('');
  const [dcInfo, setDcInfo] = useState<any>(null);
  const [dcLoading, setDcLoading] = useState(false);
  const [dcError, setDcError] = useState('');
  const [rows, setRows] = useState<Row[]>([]);

  const [lrNumber, setLrNumber] = useState('');
  const [lrDate, setLrDate] = useState('');
  const [returnDate, setReturnDate] = useState(new Date().toISOString().slice(0, 10));
  const [returnType, setReturnType] = useState('');
  const [remarks, setRemarks] = useState('');
  const [evidencePhotos, setEvidencePhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const status = String(existing?.status || '');
  const readOnly = !!existing && !EDITABLE_STATUSES.includes(status);

  /** Load the DC's rows; prefill with the saved return's qty when editing. */
  const loadDcSource = useCallback(async (id: string, ret?: any) => {
    if (!id) return;
    setDcLoading(true);
    setDcError('');
    try {
      const excl = ret?._id ? `?excludeReturnId=${encodeURIComponent(ret._id)}` : '';
      const data: any = await apiService.get(`/stock-returns/dc-source/${encodeURIComponent(id)}${excl}`);
      const saved: any[] = Array.isArray(ret?.products) ? ret.products : [];
      const byKey = new Map<string, any>();
      const bySig = new Map<string, any>();
      saved.forEach((p) => {
        if (p.dcLineKey) byKey.set(String(p.dcLineKey), p);
        bySig.set(lineSig(p), p);
      });
      const list: any[] = Array.isArray(data?.rows) ? data.rows : [];
      setDcInfo(data);
      setRows(
        list.map((r: any) => {
          const prev = byKey.get(String(r.dcLineKey)) || bySig.get(lineSig(r));
          const q = Number(prev?.returnQty) || 0;
          return {
            dcLineKey: String(r.dcLineKey),
            product: String(r.product || ''),
            class: String(r.class || ''),
            level: String(r.level || ''),
            subject: String(r.subject || ''),
            productCategory: String(r.productCategory || ''),
            specs: String(r.specs || ''),
            term: String(r.term || ''),
            sentQty: Number(r.sentQty) || 0,
            alreadyReturnedQty: Number(r.alreadyReturnedQty) || 0,
            maxReturnQty: Math.max(0, Number(r.maxReturnQty) || 0),
            returnText: q > 0 ? String(q) : '',
            reason: String(prev?.reason || ''),
            remarks: String(prev?.remarks || ''),
          };
        }),
      );
    } catch (e: any) {
      setDcInfo(null);
      setRows([]);
      setDcError(errMsg(e, 'Could not load this DC'));
    } finally {
      setDcLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (returnIdParam) {
          const ret: any = await apiService.get(`/stock-returns/${returnIdParam}`);
          if (cancelled) return;
          setExisting(ret);
          setReturnDocId(String(ret?._id || returnIdParam));
          setLrNumber(ret?.lrNumber || '');
          setLrDate(toYmd(ret?.lrDate));
          setReturnDate(toYmd(ret?.returnDate) || new Date().toISOString().slice(0, 10));
          setReturnType(ret?.returnType || '');
          setRemarks(ret?.remarks || ret?.executiveRemarks || '');
          setEvidencePhotos(Array.isArray(ret?.evidencePhotos) ? ret.evidencePhotos : []);
          const id = idOf(ret?.dcId);
          setDcId(id);
          if (EDITABLE_STATUSES.includes(String(ret?.status || '')) && id) {
            await loadDcSource(id, ret);
          }
          return;
        }
        try {
          const res: any = await apiService.get('/stock-returns/dc-sources');
          const list: DcSource[] = (Array.isArray(res) ? res : res?.data || []).map((s: any) => ({ ...s, dcId: String(s.dcId) }));
          if (cancelled) return;
          setSources(list);
          const match =
            (presetDcId && list.find((s) => s.dcId === presetDcId)) ||
            (presetOrderId && list.find((s) => String(s.dcOrderId || '') === presetOrderId)) ||
            (presetSchoolCode && list.find((s) => String(s.schoolCode || '').toLowerCase() === presetSchoolCode.toLowerCase())) ||
            null;
          if (match) {
            setDcId(match.dcId);
            await loadDcSource(match.dcId);
          } else {
            if (presetSchoolCode) setSearch(presetSchoolCode);
            setPickerOpen(true);
          }
        } catch (e: any) {
          setSourcesError(errMsg(e, 'Could not load completed DCs'));
        }
      } catch (e: any) {
        notify('Error', errMsg(e, 'Failed to load return'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [returnIdParam, presetDcId, presetOrderId, presetSchoolCode, loadDcSource]);

  const filteredSources = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return sources;
    return sources.filter((s) => {
      const text = [s.schoolName, s.schoolCode, s.dcCode, s.zone, s.lrNo].filter(Boolean).join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [sources, search]);

  const selectedSource = sources.find((s) => s.dcId === dcId);

  const pickSource = async (s: DcSource) => {
    setDcId(s.dcId);
    setPickerOpen(false);
    await loadDcSource(s.dcId);
  };

  const setRowQty = (key: string, text: string) => {
    const digits = text.replace(/[^0-9]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.dcLineKey !== key) return r;
        if (digits !== '' && Number(digits) > r.maxReturnQty) return { ...r, returnText: String(r.maxReturnQty) };
        return { ...r, returnText: digits };
      }),
    );
  };

  const patchRow = (key: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.dcLineKey === key ? { ...r, ...patch } : r)));

  const totalReturn = rows.reduce((s, r) => s + (Number(r.returnText) || 0), 0);
  const totalSent = rows.reduce((s, r) => s + r.sentQty, 0);

  const addPhoto = async () => {
    try {
      const { status: perm } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm !== 'granted') {
        notify('Permission', 'We need photo access to add evidence.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const uri = asset.uri;
      setUploadingPhoto(true);
      const formData = new FormData();
      const filename = asset.fileName || uri.split('/').pop() || 'photo.jpg';
      const type = asset.mimeType || (asset as any).file?.type || 'image/jpeg';
      if (Platform.OS === 'web') {
        const webFile = (asset as any).file;
        const blob = webFile || (await fetch(uri).then((response) => response.blob()));
        formData.append('photo', blob as any, filename);
      } else {
        formData.append('photo', { uri, name: filename, type } as any);
      }
      const token = await AsyncStorage.getItem('authToken');
      const response = await fetch(`${getApiUrl()}/stock-returns/upload-photo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || 'Upload failed');
      }
      const data = await response.json();
      const url = data.photoUrl || data.url;
      if (url) setEvidencePhotos((prev) => [...prev, url]);
    } catch (e: any) {
      notify('Error', e?.message || 'Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const save = async (target: 'Draft' | 'Submitted') => {
    if (!dcId || !dcInfo) {
      notify('Select a DC', 'Pick the completed DC this return is against.');
      return;
    }
    const products = rows
      .filter((r) => (Number(r.returnText) || 0) > 0)
      .map((r) => ({
        dcLineKey: r.dcLineKey,
        returnQty: Number(r.returnText),
        reason: r.reason || undefined,
        remarks: r.remarks.trim() || undefined,
      }));
    const over = rows.find((r) => (Number(r.returnText) || 0) > r.maxReturnQty);
    if (over) {
      notify('Invalid quantity', `Return Qty for ${over.product} cannot exceed ${over.maxReturnQty}.`);
      return;
    }
    if (target === 'Submitted') {
      if (products.length === 0) {
        notify('Return Qty required', 'Enter a Return Qty on at least one row.');
        return;
      }
      if (!lrNumber.trim()) {
        notify('LR number required', 'Enter the LR number of the return shipment before submitting.');
        return;
      }
    }
    const body = {
      dcId,
      products,
      lrNumber: lrNumber.trim(),
      lrDate: lrDate || undefined,
      returnDate: returnDate || undefined,
      returnType: returnType || undefined,
      remarks: remarks.trim() || undefined,
      evidencePhotos,
      status: target,
    };
    setBusy(target === 'Draft' ? 'draft' : 'submit');
    try {
      let sendBody: any = body;
      if (target === 'Submitted') {
        // GPS hit for this Submit (spec 3.3); a failed capture is sent as such and shown, never blocks.
        const { gps, warning: gpsWarning } = await captureSubmitGps();
        if (gpsWarning) showAlert('Location', gpsWarning);
        sendBody = { ...body, gps };
      }
      let saved: any;
      if (returnDocId) {
        saved = await apiService.put(`/stock-returns/${returnDocId}`, sendBody);
      } else {
        saved = await apiService.post('/stock-returns/executive', { ...sendBody, requestId: requestIdRef.current });
        const newId = saved?._id || saved?.data?._id || saved?.return?._id;
        if (newId) setReturnDocId(String(newId));
      }
      if (target === 'Submitted') {
        notify('Submitted', 'Return submitted. The warehouse will record what arrives.', () => navigation.goBack());
      } else {
        notify('Saved', 'Draft saved.');
      }
    } catch (e: any) {
      notify('Error', errMsg(e, 'Failed to save the return'));
    } finally {
      setBusy('');
    }
  };

  if (loading) {
    return <ScreenShell title="Stock Return" loading>{null}</ScreenShell>;
  }

  // ---------- Read-only view (anything past Draft / Sent Back) ----------
  if (readOnly && existing) {
    const label = existing.statusLabel || returnStatusLabel(status);
    const list: any[] = Array.isArray(existing.products) ? existing.products : [];
    const hasReceived = list.some((p) => p.receivedQty != null);
    const dcNo = existing?.dcId && typeof existing.dcId === 'object' ? existing.dcId.dc_code : existing.saleId;
    return (
      <ScreenShell title="View Stock Return" subtitle="Read-only">
        <Card>
          <CardTitle title={existing.returnId || `#${String(existing._id).slice(-6)}`} subtitle={existing.customerName || undefined} badge={label} />
          <View style={[styles.statusBar, { backgroundColor: returnStatusColor(status) }]} />
          <InfoRow label="Status" value={label} bold />
          <InfoRow label="School Code" value={existing.schoolCode || '-'} />
          <InfoRow label="DC No" value={dcNo || '-'} />
          <InfoRow label="LR No" value={existing.lrNumber || '-'} />
          <InfoRow label="LR Date" value={fmtDate(existing.lrDate)} />
          <InfoRow label="Return Date" value={fmtDate(existing.returnDate)} />
          {existing.returnType ? <InfoRow label="Return Type" value={existing.returnType} /> : null}
          <InfoRow label="BDE" value={existing.executiveName || '-'} />
          {existing.remarks ? <InfoRow label="Remarks" value={existing.remarks} /> : null}
        </Card>
        <PageSection title={`Books (${list.length})`}>
          {list.length === 0 ? <EmptyState icon="📦" title="No lines" /> : null}
          {list.map((p, i) => (
            <Card key={String(p._id || i)}>
              <CardTitle title={p.product || '-'} subtitle={[p.class && `Class ${p.class}`, p.level, p.productCategory].filter(Boolean).join(' · ') || undefined} />
              <InfoRow label="Sent Qty" value={String(p.sentQty ?? '-')} />
              {p.returnQty != null ? <InfoRow label="Return Qty" value={String(p.returnQty)} bold /> : null}
              {hasReceived && p.receivedQty != null ? <InfoRow label="Received Qty" value={String(p.receivedQty)} /> : null}
              {p.reason ? <InfoRow label="Reason" value={p.reason} /> : null}
            </Card>
          ))}
        </PageSection>
        {evidencePhotos.length > 0 ? (
          <PageSection title="Evidence Photos">
            <ScrollView horizontal>
              {evidencePhotos.map((u, i) => (
                <Image key={`${u}-${i}`} source={{ uri: resolvePhotoUrl(u) }} style={styles.photoThumb} />
              ))}
            </ScrollView>
          </PageSection>
        ) : null}
        <ActionRow>
          <WebButton
            title="Print Slip"
            variant="outline"
            onPress={() =>
              printReturnSlip({
                returnId: existing.returnId,
                saleId: dcNo || '',
                returnType: existing.returnType,
                status: label,
                executiveName: existing.executiveName,
                customerName: existing.customerName,
                schoolCode: existing.schoolCode,
                returnDate: existing.returnDate,
                lrNumber: existing.lrNumber,
                transport: existing.transport,
                products: list.map((p) => ({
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
              }).catch((e: any) => notify('Print', e?.message || 'Could not create the return slip'))
            }
          />
          <WebButton title="Close" onPress={() => navigation.goBack()} />
        </ActionRow>
        <View style={{ height: 24 }} />
      </ScreenShell>
    );
  }

  // ---------- Create / edit form ----------
  const editingLabel = existing ? existing.statusLabel || returnStatusLabel(status) : '';
  return (
    <ScreenShell
      title={existing ? 'Edit Stock Return' : 'New Stock Return'}
      subtitle="Return books from a completed DC"
    >
      {existing ? (
        <Card>
          <CardTitle title={existing.returnId || `#${String(existing._id).slice(-6)}`} badge={editingLabel} />
          {status === 'Sent Back' && existing.sentBackReason ? (
            <View style={styles.sentBackBox}>
              <Text style={styles.sentBackTitle}>Sent back to you</Text>
              <Text style={styles.sentBackText}>{existing.sentBackReason}</Text>
            </View>
          ) : null}
        </Card>
      ) : null}

      <PageSection title="Completed DC">
        {existing ? (
          <Text style={styles.muted}>The DC cannot be changed on a saved return.</Text>
        ) : sourcesError ? (
          <Text style={styles.error}>{sourcesError}</Text>
        ) : (
          <>
            {selectedSource && !pickerOpen ? (
              <Card>
                <CardTitle title={selectedSource.schoolName || '-'} subtitle={`${selectedSource.dcCode || ''}${selectedSource.schoolCode ? ` · ${selectedSource.schoolCode}` : ''}`} />
                <ActionRow>
                  <WebButton title="Change DC" variant="outline" onPress={() => setPickerOpen(true)} />
                </ActionRow>
              </Card>
            ) : (
              <>
                <WebInput
                  placeholder="Search by school name, school code or DC no…"
                  value={search}
                  onChangeText={setSearch}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {sources.length === 0 ? (
                  <EmptyState icon="🚚" title="No completed DCs" message="Returns can only be raised against a completed DC." />
                ) : filteredSources.length === 0 ? (
                  <Text style={styles.muted}>No DC matches your search.</Text>
                ) : (
                  filteredSources.slice(0, 50).map((s) => (
                    <TouchableOpacity key={s.dcId} style={[styles.sourceRow, s.dcId === dcId && styles.sourceRowOn]} onPress={() => pickSource(s)}>
                      <Text style={styles.sourceTitle}>{s.schoolName || '-'}</Text>
                      <Text style={styles.sourceMeta}>
                        {[s.dcCode, s.schoolCode, s.zone, s.completedAt ? `Completed ${fmtDate(s.completedAt)}` : '', s.viaPreDcException ? 'Pre-DC exception' : '', s.totalSentQty != null ? `Sent ${s.totalSentQty}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </TouchableOpacity>
                  ))
                )}
                {filteredSources.length > 50 ? <Text style={styles.muted}>Showing 50 — refine the search.</Text> : null}
              </>
            )}
          </>
        )}
      </PageSection>

      {dcLoading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} /> : null}
      {dcError ? (
        <Card>
          <Text style={styles.error}>{dcError}</Text>
        </Card>
      ) : null}

      {dcInfo && !dcLoading ? (
        <>
          <Card>
            <CardTitle title={dcInfo.customerName || '-'} subtitle={dcInfo.dcCode || undefined} />
            <InfoRow label="School Code" value={dcInfo.schoolCode || '-'} />
            <InfoRow label="School Type" value={dcInfo.schoolType || '-'} />
            <InfoRow label="Zone" value={dcInfo.zone || '-'} />
            <InfoRow label="Town" value={dcInfo.town || '-'} />
            <InfoRow label="Contact" value={[dcInfo.contactPerson, dcInfo.contactMobile].filter(Boolean).join(' · ') || '-'} />
            <InfoRow label="Transport" value={dcInfo.transport || '-'} />
            <InfoRow label="DC LR No" value={dcInfo.lrNo || '-'} />
          </Card>

          <PageSection title={`Books (${rows.length})`} description="Sent Qty comes from the DC. Enter how many of each are being returned.">
            {rows.length === 0 ? <EmptyState icon="📦" title="No returnable lines on this DC" /> : null}
            {rows.map((r) => (
              <Card key={r.dcLineKey}>
                <CardTitle
                  title={r.product || '-'}
                  subtitle={[r.class && `Class ${r.class}`, r.level || r.term, r.productCategory].filter(Boolean).join(' · ') || undefined}
                />
                {r.subject || r.specs ? <InfoRow label="Details" value={[r.subject, r.specs].filter(Boolean).join(' · ')} /> : null}
                <InfoRow label="Sent Qty" value={String(r.sentQty)} />
                <InfoRow label="Already returned" value={String(r.alreadyReturnedQty)} />
                <InfoRow label="Max" value={String(r.maxReturnQty)} bold />
                <WebLabel>{`Return Qty (0 – ${r.maxReturnQty})`}</WebLabel>
                <WebInput
                  value={r.returnText}
                  onChangeText={(t) => setRowQty(r.dcLineKey, t)}
                  keyboardType="number-pad"
                  placeholder="0"
                  editable={r.maxReturnQty > 0}
                />
                {(Number(r.returnText) || 0) > 0 ? (
                  <WebSelect
                    label="Reason (optional)"
                    value={r.reason}
                    onValueChange={(v) => patchRow(r.dcLineKey, { reason: v })}
                    placeholder="Select reason"
                    items={RETURN_REASONS.map((x) => ({ label: x, value: x }))}
                  />
                ) : null}
              </Card>
            ))}
            <Card>
              <InfoRow label="Total Sent" value={String(totalSent)} />
              <InfoRow label="Total Return" value={String(totalReturn)} bold />
            </Card>
          </PageSection>

          <PageSection title="Shipment">
            <WebLabel>LR Number * (required to submit)</WebLabel>
            <WebInput value={lrNumber} onChangeText={setLrNumber} placeholder="Lorry receipt number" autoCapitalize="characters" />
            <WebLabel>LR Date</WebLabel>
            <PickDateField placeholder="Select date" value={lrDate} onChange={setLrDate} />
            <WebLabel>Return Date</WebLabel>
            <PickDateField placeholder="Select date" value={returnDate} onChange={setReturnDate} />
            <WebSelect
              label="Return Type"
              value={returnType}
              onValueChange={setReturnType}
              placeholder="Select (optional)"
              items={RETURN_TYPES.map((x) => ({ label: x, value: x }))}
            />
            <WebLabel>Remarks</WebLabel>
            <WebInput value={remarks} onChangeText={setRemarks} placeholder="Optional" multiline />
          </PageSection>

          <PageSection title="Evidence Photos" description="Optional">
            <TouchableOpacity style={styles.photoButton} onPress={addPhoto} disabled={uploadingPhoto}>
              {uploadingPhoto ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.photoButtonText}>+ Choose Photo</Text>}
            </TouchableOpacity>
            {evidencePhotos.length > 0 ? (
              <ScrollView horizontal>
                {evidencePhotos.map((u, i) => (
                  <View key={`${u}-${i}`} style={styles.photoWrap}>
                    <Image source={{ uri: resolvePhotoUrl(u) }} style={styles.photoThumb} />
                    <TouchableOpacity style={styles.photoRemove} onPress={() => setEvidencePhotos((prev) => prev.filter((_, j) => j !== i))}>
                      <Text style={styles.photoRemoveText}>×</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            ) : null}
          </PageSection>

          <ActionRow>
            <WebButton title="Save Draft" variant="outline" onPress={() => save('Draft')} loading={busy === 'draft'} disabled={!!busy} />
            <WebButton
              title={status === 'Sent Back' ? 'Resubmit' : 'Submit'}
              variant="success"
              onPress={() => save('Submitted')}
              loading={busy === 'submit'}
              disabled={!!busy}
            />
          </ActionRow>
        </>
      ) : null}
      <View style={{ height: 32 }} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  statusBar: { height: 3, borderRadius: 2, marginVertical: 6 },
  muted: { fontSize: 13, color: colors.textSecondary, marginVertical: 6 },
  error: { fontSize: 14, color: colors.error, fontWeight: '600' },
  sentBackBox: { backgroundColor: '#FFF7ED', borderColor: '#FDBA74', borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 8 },
  sentBackTitle: { fontSize: 13, fontWeight: '700', color: '#C2410C', marginBottom: 2 },
  sentBackText: { fontSize: 14, color: '#7C2D12' },
  sourceRow: { borderWidth: 1, borderColor: '#DCE3EC', borderRadius: 10, padding: 12, marginTop: 8, backgroundColor: '#FFFFFF' },
  sourceRowOn: { borderColor: colors.primary, backgroundColor: '#EFF6FF' },
  sourceTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  sourceMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  photoButton: { backgroundColor: colors.backgroundLight, borderWidth: 1, borderStyle: 'dashed', borderColor: '#DCE3EC', borderRadius: 10, padding: 14, alignItems: 'center', marginBottom: 12 },
  photoButtonText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  photoWrap: { marginRight: 12, position: 'relative' },
  photoThumb: { width: 80, height: 80, borderRadius: 10, marginRight: 8 },
  photoRemove: { position: 'absolute', top: 4, right: 4, backgroundColor: colors.error, width: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  photoRemoveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
