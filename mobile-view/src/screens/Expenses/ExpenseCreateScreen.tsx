import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Modal, Platform, Alert } from 'react-native';
import DateTimePicker from '../../ui/SafeDateTimePicker';
import * as ImagePicker from 'expo-image-picker';
import { launchInAppCamera } from '../../services/photo';
import * as DocumentPicker from 'expo-document-picker';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { apiService } from '../../services/api';
import ScreenShell from '../../ui/ScreenShell';
import { WebInput, WebButton, WebSelect } from '../../ui/WebPrimitives';
import MessageBanner from '../../components/MessageBanner';
import { appendFileToFormData, MAX_BILL_BYTES, type PickedFile } from '../../lib/expenseFiles';

import { ymdToDmy } from '../../utils/dateFormat';
/** Per-km rates for Bike / Car come from GET /expenses/policy (defaults ₹2.80 / ₹8) — web lib/expenseTravelRates.ts */
type TravelPerKmRates = { bikeRatePerKm?: number; carRatePerKm?: number };

type ExpenseType = '' | 'travel' | 'food' | 'accommodation' | 'others';

type FieldKey = 'receiptNumber' | 'remarks' | 'bill' | 'hotelName' | 'hotelAddress' | 'checkInDate' | 'checkOutDate' | 'approxKms';
type FieldErrors = Partial<Record<FieldKey, string>>;

const TYPE_OPTIONS = [
  { label: 'Travel', value: 'travel' },
  { label: 'Food', value: 'food' },
  { label: 'Accommodation', value: 'accommodation' },
  { label: 'Others', value: 'others' },
];

const TRAVEL_MODES = ['Bike', 'Car', 'Bus', 'Train', 'Flight', 'Auto'];

function resolveRates(rates?: TravelPerKmRates) {
  const bike = Number(rates?.bikeRatePerKm);
  const car = Number(rates?.carRatePerKm);
  return { bikeRatePerKm: bike > 0 ? bike : 2.8, carRatePerKm: car > 0 ? car : 8 };
}

const isPerKmMode = (mode: string) => mode === 'Bike' || mode === 'Car';

function calcTravelAmount(mode: string, kms: number, rates?: TravelPerKmRates): string {
  if (!isPerKmMode(mode) || kms <= 0) return '';
  const r = resolveRates(rates);
  return (kms * (mode === 'Bike' ? r.bikeRatePerKm : r.carRatePerKm)).toFixed(2);
}

const todayIso = () => new Date().toISOString().split('T')[0];

const emptyForm = () => ({
  type: '' as ExpenseType,
  date: todayIso(),
  amount: '',
  receiptNumber: '',
  remarks: '',
  transportType: '',
  travelFrom: '',
  travelTo: '',
  approxKms: '',
  hotelName: '',
  hotelAddress: '',
  checkInDate: '',
  checkOutDate: '',
});

type DateField = 'date' | 'checkInDate' | 'checkOutDate';

/** Expense dates: the last 45 days, today included (the server checks the same window). */
const EXPENSE_BACKDATE_DAYS = 45;
function expenseDateBounds(): { min: Date; max: Date } {
  const max = new Date();
  max.setHours(0, 0, 0, 0);
  const min = new Date(max);
  min.setDate(min.getDate() - EXPENSE_BACKDATE_DAYS);
  return { min, max };
}

/** Bills per expense (the server accepts up to 10). */
const MAX_BILLS = 10;

export default function ExpenseCreateScreen({ navigation }: any) {
  const [rates, setRates] = useState<TravelPerKmRates>({});
  // Travel modes that need a bill / ticket upload (Super Admin → Expense Policy).
  const [ticketModes, setTicketModes] = useState<string[] | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [routeRevision, refreshRoute] = useState(0);
  const payableDay = usePayableDay(form.date, form.type === 'travel', routeRevision);
  const [billFiles, setBillFiles] = useState<PickedFile[]>([]);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [datePicker, setDatePicker] = useState<DateField | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    apiService
      .get('/expenses/policy')
      .then((policy: TravelPerKmRates & { requireTicketForModes?: string[] }) => {
        setRates(policy || {});
        setTicketModes(Array.isArray(policy?.requireTicketForModes) ? policy.requireTicketForModes : []);
      })
      .catch(() => setRates({}));
  }, []);

  const isTravelType = form.type === 'travel';
  // GPS km recorded between Start Day and End Day on the expense date (read-only, from the server).
  const [gps, setGps] = useState<{
    gpsKm: number;
    window?: string;
    signInAt?: string | null;
    signOutAt?: string | null;
    roadKm?: { bike: number | null; car: number | null } | null;
  } | null>(null);
  useEffect(() => {
    if (!form.date) return;
    let live = true;
    setGps(null);
    apiService
      .get(`/expenses/gps-km?date=${encodeURIComponent(form.date)}`)
      .then((d: any) => live && setGps(d || { gpsKm: 0 }))
      .catch(() => live && setGps({ gpsKm: 0 }));
    return () => {
      live = false;
    };
  }, [form.date]);
  // Bike / Car: Google Maps shortest road km of the day's legs (start point -> schools) when the server has it.
  const roadMode = form.transportType === 'Bike' ? 'bike' : form.transportType === 'Car' ? 'car' : null;
  const roadKm = roadMode ? gps?.roadKm?.[roadMode] : null;
  const shownKm = roadKm != null ? roadKm : Number(gps?.gpsKm || 0);
  const needsHotel = form.type === 'food' || form.type === 'accommodation';
  const isStay = form.type === 'accommodation';
  const amountLocked = isTravelType && isPerKmMode(form.transportType);
  const reimbursement = reimbursementState(payableDay, form.transportType);
  const serverTravel = amountLocked && reimbursement.locked;
  const autoAmount = amountLocked ? calcTravelAmount(form.transportType, Number(form.approxKms) || 0, rates) : '';
  const amountValue = serverTravel ? String(reimbursement.quote?.amount ?? '') : amountLocked ? autoAmount : form.amount;
  // Travel needs a bill / ticket only in the modes the expense policy lists; other types always need a bill.
  const billOptional =
    isTravelType &&
    !!form.transportType &&
    ticketModes !== null &&
    !ticketModes.some((m) => m.trim().toLowerCase() === form.transportType.toLowerCase());

  const update = (patch: Partial<ReturnType<typeof emptyForm>>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    const keys = Object.keys(patch) as FieldKey[];
    if (keys.some((k) => fieldErrors[k])) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        keys.forEach((k) => delete next[k]);
        return next;
      });
    }
  };

  const showError = (msg: string) => {
    setErrorMessage(msg);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const acceptFile = (file: PickedFile) => {
    const isImage = file.mimeType.startsWith('image/');
    const isPdf = file.mimeType === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!isImage && !isPdf) {
      showError('Only image files (JPG, PNG) and PDF files are allowed');
      return;
    }
    if (file.size != null && file.size > MAX_BILL_BYTES) {
      showError('File size must be less than 5MB');
      return;
    }
    setBillFiles((prev) => {
      if (prev.length >= MAX_BILLS) {
        showError(`You can add up to ${MAX_BILLS} bills.`);
        return prev;
      }
      return [...prev, isPdf ? { ...file, mimeType: 'application/pdf' } : file];
    });
    setFieldErrors((prev) => ({ ...prev, bill: undefined }));
  };

  // "Choose Photo" → Camera or Upload Bill. Several bills can be added to one expense.
  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      showError('Camera access is required to take a bill photo.');
      return;
    }
    const result = await launchInAppCamera({ quality: 0.7 });
    if (result.canceled || !result.assets?.[0]) return;
    const a = result.assets[0];
    acceptFile({
      uri: a.uri,
      name: a.fileName || `bill-${Date.now()}.jpg`,
      mimeType: a.mimeType || 'image/jpeg',
      size: a.fileSize ?? null,
      webFile: (a as any).file,
    });
  };

  const uploadBills = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/*', 'application/pdf'],
      copyToCacheDirectory: true,
      multiple: true,
    });
    if (result.canceled || !result.assets?.length) return;
    for (const a of result.assets) {
      acceptFile({
        uri: a.uri,
        name: a.name || 'bill',
        mimeType: a.mimeType || (/\.pdf$/i.test(a.name || '') ? 'application/pdf' : 'image/jpeg'),
        size: a.size ?? null,
        webFile: (a as any).file,
      });
    }
  };

  const choosePhoto = () => {
    if (Platform.OS === 'web') {
      void uploadBills();
      return;
    }
    Alert.alert('Choose Photo', 'Add a bill', [
      { text: 'Camera', onPress: () => void takePhoto() },
      { text: 'Upload Bill', onPress: () => void uploadBills() },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    if (isTravelType && amountLocked && !serverTravel && !(Number(form.approxKms) > 0)) errors.approxKms = 'Enter the kilometres travelled.';
    if (needsHotel) {
      if (!form.hotelName.trim()) errors.hotelName = 'Hotel Name is required.';
      if (!form.hotelAddress.trim()) errors.hotelAddress = 'Hotel Address is required.';
    }
    if (isStay) {
      if (!form.checkInDate) errors.checkInDate = 'Check-in Date is required.';
      if (!form.checkOutDate) errors.checkOutDate = 'Check-out Date is required.';
      else if (form.checkInDate && form.checkOutDate < form.checkInDate) {
        errors.checkOutDate = 'Check-out must be on or after Check-in.';
      }
    }
    if (!billOptional && billFiles.length === 0) errors.bill = 'Bill upload is required.';
    return errors;
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    if (serverTravel && !reimbursement.ready) {
      showError('No unclaimed verified travel is available, or the workday is still pending.');
      return;
    }
    if (!form.type || (!isStay && !form.date) || !(Number(amountValue) > 0)) {
      showError(amountLocked ? 'Enter the kilometres travelled to calculate the amount' : 'Please fill in Type, Date and Amount');
      return;
    }
    if (isTravelType && (!form.transportType || (!serverTravel && (!form.travelFrom.trim() || !form.travelTo.trim())))) {
      showError('Please fill in all required travel fields (Travel mode, From, To)');
      return;
    }
    const errors = validate();
    setFieldErrors(errors);
    const firstError = Object.values(errors).find(Boolean);
    if (firstError) {
      showError(firstError);
      return;
    }

    setSubmitting(true);
    try {
      const expenseData: Record<string, string | number | undefined> = {
        title: `${form.type.charAt(0).toUpperCase() + form.type.slice(1)} Expense`,
        category: form.type,
        amount: serverTravel ? undefined : Number(amountValue),
        date: isStay ? form.checkInDate || form.date : form.date,
        receiptNumber: form.receiptNumber.trim() || undefined,
        employeeRemarks: form.remarks.trim() || undefined,
        status: 'Pending',
      };
      if (isTravelType) {
        expenseData.transportType = form.transportType;
        expenseData.travelFrom = form.travelFrom.trim();
        expenseData.travelTo = form.travelTo.trim();
        if (!serverTravel && form.approxKms) expenseData.approxKms = Number(form.approxKms);
        if (serverTravel) expenseData.payableLegIds = JSON.stringify(reimbursement.quote?.legIds);
      }
      if (needsHotel) {
        expenseData.hotelName = form.hotelName.trim();
        expenseData.hotelAddress = form.hotelAddress.trim();
      }
      if (isStay) {
        expenseData.checkInDate = form.checkInDate;
        expenseData.checkOutDate = form.checkOutDate;
      }

      if (billFiles.length) {
        const formData = new FormData();
        Object.entries(expenseData).forEach(([key, value]) => {
          if (value !== undefined && value !== null) formData.append(key, String(value));
        });
        for (const file of billFiles) await appendFileToFormData(formData, 'bill', file);
        await apiService.upload('/expenses/create', formData);
      } else {
        const body: Record<string, string | number> = {};
        Object.entries(expenseData).forEach(([k, v]) => {
          if (v !== undefined) body[k] = v;
        });
        await apiService.post('/expenses/create', body);
      }

      navigation.navigate('ExpenseMy', { view: 'pending' });
      setForm(emptyForm());
      setBillFiles([]);
    } catch (e: any) {
      showError(e?.message || 'Failed to create expense');
      if (serverTravel) refreshRoute((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const errorText = (key: FieldKey) => (fieldErrors[key] ? <Text style={styles.fieldError}>{fieldErrors[key]}</Text> : null);
  const errStyle = (key: FieldKey) => (fieldErrors[key] ? styles.inputError : null);

  const DateInput = ({ field, label }: { field: DateField; label: string }) => (
    <View style={styles.fieldContainer}>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity
        style={[styles.dateTouchable, field !== 'date' && errStyle(field as FieldKey)]}
        onPress={() => setDatePicker(field)}
      >
        <Text style={[styles.dateText, !form[field] && styles.datePlaceholder]}>{ymdToDmy(form[field]) || 'Tap to pick date'}</Text>
        <Text>📅</Text>
      </TouchableOpacity>
      {field !== 'date' ? errorText(field as FieldKey) : null}
    </View>
  );

  return (
    <ScreenShell noScroll title="Create Expense" contentContainerStyle={{ flex: 1, minHeight: 0 }}>
      <View style={styles.page}>
        <ScrollView
          ref={scrollRef}
          style={styles.content}
          contentContainerStyle={styles.contentContainer}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
        >
          {errorMessage && <MessageBanner type="error" message={errorMessage} onDismiss={() => setErrorMessage(null)} />}
          {!serverTravel && <View style={styles.gpsCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.gpsTitle}>
                {roadKm != null ? `Google Maps road KM (${form.transportType})` : 'GPS recorded KM'} · {ymdToDmy(isStay ? form.checkInDate || form.date : form.date)}
              </Text>
              <Text style={styles.hint}>
                {roadKm != null
                  ? 'Shortest road distance from your start point to each school, as in Google Maps. Read-only; your manager sees it with your claimed km.'
                  : gps?.window === 'sign_in_out'
                  ? `Start Day → ${gps.signOutAt ? 'End Day' : 'now (day not ended)'}. Read-only; your manager sees it with your claimed km.`
                  : 'No Start Day on this date; GPS points of the whole day are counted. Read-only.'}
              </Text>
            </View>
            <Text style={styles.gpsKm}>{gps ? `${shownKm.toFixed(2)} km` : '…'}</Text>
          </View>}

          <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Expense</Text>
          <WebSelect
            label="Type *"
            value={form.type}
            placeholder="Select expense type"
            onValueChange={(v) =>
              update({
                type: v as ExpenseType,
                transportType: '',
                travelFrom: '',
                travelTo: '',
                approxKms: '',
                hotelName: '',
                hotelAddress: '',
                checkInDate: '',
                checkOutDate: '',
              })
            }
            items={TYPE_OPTIONS}
          />

          {!isStay && <DateInput field="date" label="Date *" />}
          </View>

          {isTravelType && (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>Travel Details</Text>
              <WebSelect
                label="Travel mode *"
                value={form.transportType}
                onValueChange={(v) => update({ transportType: v })}
                items={TRAVEL_MODES.map((m) => ({ label: m, value: m }))}
                placeholder="Select mode"
              />
              {serverTravel ? (
                <View>
                  {payableDay && payableDayLines(payableDay, gps?.gpsKm).map((line, i) => <Text key={i}>{line}</Text>)}
                  <Text>{reimbursement.ready ? `Unclaimed ${reimbursement.quote?.km} km · ₹${reimbursement.quote?.amount}` : 'Waiting for a completed, verified route.'}</Text>
                  <WebButton title="Refresh payable travel" onPress={() => refreshRoute((n) => n + 1)} />
                </View>
              ) : <>
              <FormField label="From *" value={form.travelFrom} onChangeText={(t) => update({ travelFrom: t })} placeholder="Enter origin location" />
              <FormField label="To *" value={form.travelTo} onChangeText={(t) => update({ travelTo: t })} placeholder="Enter destination location" />
              <FormField
                label={`Kilometres claimed${amountLocked ? ' *' : ''}`}
                value={form.approxKms}
                onChangeText={(t) => update({ approxKms: t })}
                placeholder="Enter kilometres you are claiming"
                keyboardType="decimal-pad"
                error={fieldErrors.approxKms}
              />
              </>}
            </View>
          )}

          {needsHotel && (
            <View style={[styles.sectionCard, styles.sectionAmber]}>
              <Text style={styles.sectionTitle}>{isStay ? 'Stay Details' : 'Hotel Details'}</Text>
              {isStay && (
                <>
                  <DateInput field="checkInDate" label="Check-in Date *" />
                  <DateInput field="checkOutDate" label="Check-out Date *" />
                </>
              )}
              <FormField
                label="Hotel Name *"
                value={form.hotelName}
                onChangeText={(t) => update({ hotelName: t })}
                placeholder="Enter hotel name"
                error={fieldErrors.hotelName}
              />
              <FormField
                label="Hotel Address *"
                value={form.hotelAddress}
                onChangeText={(t) => update({ hotelAddress: t })}
                placeholder="Enter hotel address"
                multiline
                error={fieldErrors.hotelAddress}
              />
            </View>
          )}

          <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Amount & bill</Text>
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Amount *</Text>
            <WebInput
              style={[styles.input, amountLocked && styles.inputLocked]}
              value={amountValue}
              onChangeText={(t) => {
                if (!amountLocked) update({ amount: t });
              }}
              placeholder={amountLocked ? 'Calculated from kilometres' : '0.00'}
              keyboardType="decimal-pad"
              editable={!amountLocked}
            />
            {amountLocked && (
              <Text style={styles.hint}>Calculated automatically from the kilometres claimed.</Text>
            )}
          </View>

          <FormField
            label="Bill Number"
            value={form.receiptNumber}
            onChangeText={(t) => update({ receiptNumber: t })}
            placeholder="Optional"
            error={fieldErrors.receiptNumber}
          />

          <FormField
            label="Remarks"
            value={form.remarks}
            onChangeText={(t) => update({ remarks: t })}
            placeholder="What was this expense for?"
            multiline
            error={fieldErrors.remarks}
          />

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>{`${isTravelType ? 'Upload Bill / Ticket' : 'Upload Bill'}${billOptional ? ` (optional for ${form.transportType})` : ' *'}`}</Text>
            <View style={styles.uploadRow}>
              <TouchableOpacity style={[styles.uploadButton, errStyle('bill')]} onPress={choosePhoto} disabled={submitting}>
                <Text style={styles.uploadButtonText}>{billFiles.length ? 'Choose Photo (add another bill)' : 'Choose Photo'}</Text>
              </TouchableOpacity>
            </View>
            {billFiles.map((file, i) => (
              <View key={`${file.uri}-${i}`} style={styles.fileRow}>
                <Text style={styles.fileName} numberOfLines={1}>
                  {`${i + 1}. ${file.name}`}
                </Text>
                <TouchableOpacity onPress={() => setBillFiles((prev) => prev.filter((_, j) => j !== i))}>
                  <Text style={styles.removeText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ))}
            {errorText('bill')}
            <Text style={styles.hint}>Camera photo or bill (JPG, PNG, PDF, max 5MB each). Up to 10 bills.</Text>
          </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <WebButton title={submitting ? 'Creating...' : 'Create Expense'} onPress={handleSubmit} loading={submitting} disabled={submitting} />
          <WebButton title="Cancel" onPress={() => navigation.goBack()} variant="outline" disabled={submitting} />
        </View>
      </View>

      {datePicker && (
        <DatePickerModal
          value={form[datePicker]}
          title={datePicker === 'date' ? 'Expense date' : datePicker === 'checkInDate' ? 'Check-in date' : 'Check-out date'}
          minimumDate={(() => {
            const { min } = expenseDateBounds();
            const checkIn = datePicker === 'checkOutDate' && form.checkInDate ? new Date(form.checkInDate + 'T00:00:00') : null;
            return checkIn && checkIn > min ? checkIn : min;
          })()}
          maximumDate={expenseDateBounds().max}
          onClose={() => setDatePicker(null)}
          onChange={(d) => update({ [datePicker]: d } as any)}
        />
      )}
    </ScreenShell>
  );
}

function DatePickerModal({
  value,
  title,
  onClose,
  onChange,
  minimumDate,
  maximumDate,
}: {
  value: string;
  title: string;
  onClose: () => void;
  onChange: (isoDate: string) => void;
  minimumDate?: Date;
  maximumDate?: Date;
}) {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const start = (() => {
    const v = value ? new Date(value + 'T00:00:00') : maximumDate || new Date();
    if (minimumDate && v < minimumDate) return minimumDate;
    if (maximumDate && v > maximumDate) return maximumDate;
    return v;
  })();
  if (Platform.OS === 'web') {
    return (
      <Modal visible transparent animationType="fade">
        <TouchableOpacity style={styles.dateOverlay} activeOpacity={1} onPress={onClose} />
        <View style={styles.datePickerBox}>
          <View style={styles.datePickerHeader}>
            <Text style={styles.datePickerTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.doneText}>Done</Text>
            </TouchableOpacity>
          </View>
          <View style={{ padding: 16 }}>
            {React.createElement('input', {
              type: 'date',
              value: value || '',
              min: minimumDate ? ymd(minimumDate) : undefined,
              max: maximumDate ? ymd(maximumDate) : undefined,
              onChange: (e: any) => onChange(e.target.value),
              style: { fontSize: 16, padding: 8 },
            })}
          </View>
        </View>
      </Modal>
    );
  }
  return (
    <Modal visible transparent animationType="slide">
      <TouchableOpacity style={styles.dateOverlay} activeOpacity={1} onPress={onClose} />
      <View style={styles.datePickerBox}>
        <View style={styles.datePickerHeader}>
          <Text style={styles.datePickerTitle}>{title}</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.doneText}>Done</Text>
          </TouchableOpacity>
        </View>
        <DateTimePicker
          value={start}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'calendar'}
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(_, d) => {
            if (d) {
              const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
              onChange(local.toISOString().split('T')[0]);
            }
            if (Platform.OS === 'android') onClose();
          }}
        />
      </View>
    </Modal>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  error,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'decimal-pad';
  multiline?: boolean;
  error?: string;
}) {
  return (
    <View style={styles.fieldContainer}>
      <Text style={styles.label}>{label}</Text>
      <WebInput
        style={[styles.input, multiline && styles.textArea, error ? styles.inputError : null]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        keyboardType={keyboardType}
        multiline={multiline}
        numberOfLines={multiline ? 3 : undefined}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0 },
  content: { flex: 1, minHeight: 0 },
  contentContainer: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  footer: {
    flexShrink: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F7',
    backgroundColor: colors.backgroundLight,
  },
  fieldContainer: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 },
  input: {
    backgroundColor: colors.backgroundLight,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 0,
  },
  inputLocked: { backgroundColor: colors.backgroundMuted, fontWeight: '600' },
  gpsCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 12, padding: 12, marginBottom: 14 },
  gpsTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  gpsKm: { fontSize: 20, fontWeight: '800', color: colors.primaryDark },
  inputError: { borderColor: colors.error },
  fieldError: { fontSize: 13, color: colors.error, marginTop: 4 },
  textArea: { minHeight: 70, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.textTertiary, marginTop: 6 },
  dateTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundLight,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  dateText: { fontSize: 15, color: colors.textPrimary },
  datePlaceholder: { color: colors.textMuted },
  sectionCard: {
    marginBottom: 12,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EEF2F7',
    backgroundColor: colors.backgroundLight,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  sectionAmber: { borderLeftWidth: 3, borderLeftColor: '#F59E0B' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 },
  uploadRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  uploadButton: {
    flexGrow: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  uploadButtonText: { fontSize: 14, fontWeight: '600', color: colors.primaryDark },
  fileRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 8 },
  fileName: { flex: 1, fontSize: 13, color: colors.textPrimary },
  removeText: { color: colors.error, fontWeight: '600', fontSize: 13 },
  dateOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  datePickerBox: {
    backgroundColor: colors.backgroundLight,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
  },
  datePickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  datePickerTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  doneText: { color: colors.primaryDark, fontWeight: '700', fontSize: 15 },
});
import { payableDayLines, reimbursementState } from '../../lib/payableTravel';
import { usePayableDay } from '../../services/payableRoute';
