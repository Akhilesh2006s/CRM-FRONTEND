import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  Alert,
  Platform,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import DateTimePicker from '../../ui/SafeDateTimePicker';
import { apiService } from '../../services/api';
import { phoneDigitsError, sanitizePhoneDigits } from '../../utils/phone';
import { useAuth } from '../../context/AuthContext';
import { colors } from '../../theme/colors';
import ScreenShell, { PageSection } from '../../ui/ScreenShell';
import { WebInput, WebButton, WebSelect, WebLabel } from '../../ui/WebPrimitives';
import { Card, CardTitle, Badge, InfoRow, ActionRow, EmptyState, SectionTitle, toneFor, type Tone } from '../../ui/Kit';
import { navigateRoot } from '../../navigation/navigationRef';
import { DueRenewalsCard, type DueRenewalRow } from '../../components/clients/DueRenewalsCard';
import { RenewalSchoolsCard } from '../../components/clients/RenewalSchoolsCard';

import { captureSubmitGps } from '../../services/location';
import { ContractEditor } from '../../components/clients/ContractEditor';
import {
  followUpLineError,
  followUpLineFromLead,
  followUpLinePayload,
  followUpStatusOptions,
  isDroppedStatus,
  isPricedStatus,
  newCrossSaleFollowUpLine,
  withFollowUpStatus,
  type RenewalFollowUpLine,
} from '../../lib/crm/renewalFollowUp';

type DcOrderRow = {
  _id: string;
  school_name?: string;
  school_code?: string;
  dc_code?: string;
  contact_person?: string;
  contact_mobile?: string;
  zone?: string;
  address?: string;
  pincode?: string;
  city?: string;
  state?: string;
  region?: string;
  area?: string;
  location?: string;
  contract_years?: number;
  contract_start?: string;
  contract_end?: string;
  products?: Array<{ product_name?: string; quantity?: number; term?: string }>;
};

type Lead = {
  _id: string;
  school_name?: string;
  school_code?: string;
  contact_person?: string;
  contact_mobile?: string;
  zone?: string;
  status?: string;
  priority?: string;
  follow_up_date?: string;
  location?: string;
  createdAt?: string;
  remarks?: string;
  recommendations?: string;
  products?: any[];
  school_id?: any;
};

/** What the BDE expects for each product this year (Renewal create form). */
type RenewalOption = 'renewed' | 'not_renewed' | 'cross_sale';

const RENEWAL_OPTIONS: { label: string; value: RenewalOption }[] = [
  { label: 'Renewed', value: 'renewed' },
  { label: 'Not Renewed', value: 'not_renewed' },
  { label: 'Cross-Sale', value: 'cross_sale' },
];

/** Matches web renewal create / update product lines. */
type RenewProductLine = {
  product_name: string;
  term: string;
  strength: number | '';
  renewal_pct: number | '';
  isFromPreviousDc: boolean;
  /** Create form only: Renewed / Not Renewed / Cross-Sale, price and not-renewed reason. */
  option?: RenewalOption;
  unit_price?: number | '';
  reason?: string;
};

const PRIORITIES = [
  { label: 'Hot', value: 'Hot' },
  { label: 'Warm', value: 'Warm' },
  { label: 'Cold', value: 'Cold' },
];

const TERMS = ['Term 1', 'Term 2', 'Both'].map((t) => ({ label: t, value: t }));

function dedupeSchoolProducts(products?: DcOrderRow['products']) {
  const seen = new Set<string>();
  const out: Array<{ product_name: string; term: string }> = [];
  for (const p of products || []) {
    const name = (p.product_name || '').trim();
    if (!name) continue;
    const term = p.term || 'Term 1';
    const key = `${name}::${term}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ product_name: name, term });
  }
  return out;
}

function buildRenewProductsFromSchool(school: DcOrderRow | null): RenewProductLine[] {
  const deduped = dedupeSchoolProducts(school?.products);
  if (deduped.length > 0) {
    return deduped.map((p): RenewProductLine => ({
      product_name: p.product_name,
      term: p.term,
      strength: '',
      unit_price: '',
      renewal_pct: '',
      isFromPreviousDc: true,
      option: 'renewed',
      reason: '',
    }));
  }
  return [emptyAdditionalLine()];
}

function schoolDisplayCode(row: DcOrderRow | null) {
  if (!row) return '-';
  return (row.school_code || row.dc_code || '').trim() || '-';
}

/** Same as displayField but empty for blank values (InfoRow hides it). */
function optField(v?: string | number | null) {
  const d = displayField(v);
  return d === '—' ? undefined : d;
}

function displayField(v?: string | number | null) {
  if (v === undefined || v === null) return '—';
  const s = String(v).trim();
  return s || '—';
}

function leadSchoolCode(lead: Lead) {
  if (lead.school_code) return lead.school_code;
  const sid = lead.school_id;
  if (sid && typeof sid === 'object') {
    return (sid.school_code || sid.dc_code || '').trim() || '-';
  }
  return '-';
}

function formatRenewalProductMeta(p: {
  strength?: number;
  quantity?: number;
  renewal_pct?: number;
  chance?: number;
}): string {
  const parts: string[] = [];
  const strength = Number(p.strength ?? p.quantity);
  if (Number.isFinite(strength) && strength > 0) parts.push(`Strength: ${strength}`);
  const raw = p.renewal_pct ?? p.chance;
  if (raw != null && String(raw) !== '' && Number.isFinite(Number(raw))) {
    parts.push(`Chance: ${Number(raw)}%`);
  }
  return parts.join(' · ');
}

function renewalPriorityTone(priority?: string): Tone {
  const p = String(priority || 'Warm').toLowerCase();
  if (p === 'hot') return 'error';
  if (p === 'warm') return 'warning';
  if (p === 'cold') return 'info';
  return toneFor(priority);
}

function priorityColor(priority?: string) {
  switch (priority?.toLowerCase()) {
    case 'hot':
      return { bg: '#FEE2E2', text: '#991B1B' };
    case 'warm':
      return { bg: '#FFEDD5', text: '#9A3412' };
    case 'cold':
      return { bg: '#DBEAFE', text: '#1E40AF' };
    default:
      return { bg: '#F1F5F9', text: '#475569' };
  }
}

function emptyAdditionalLine(): RenewProductLine {
  return {
    product_name: '',
    term: 'Term 1',
    strength: '',
    unit_price: '',
    renewal_pct: 100,
    isFromPreviousDc: false,
    option: 'cross_sale',
    reason: '',
  };
}

/** Matches web `dashboard/leads/renewal` */
export default function LeadsRenewalListScreen() {
  const { user } = useAuth();
  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [zones, setZones] = useState<string[]>([]);
  const [zoneFilter, setZoneFilter] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [mobileFilter, setMobileFilter] = useState('');
  const [productNames, setProductNames] = useState<string[]>([]);

  const [schoolQuery, setSchoolQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<DcOrderRow[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<DcOrderRow | null>(null);
  const [schoolDetailLoading, setSchoolDetailLoading] = useState(false);
  const [renewContactPerson, setRenewContactPerson] = useState('');
  const [renewContactMobile, setRenewContactMobile] = useState('');
  const [renewRemarks, setRenewRemarks] = useState('');
  const [renewRecommendations, setRenewRecommendations] = useState('');
  const [renewProducts, setRenewProducts] = useState<RenewProductLine[]>([emptyAdditionalLine()]);
  const [creatingRenewal, setCreatingRenewal] = useState(false);
  const [dueRefreshKey, setDueRefreshKey] = useState(0);
  const isAdmin = user?.role === 'Admin' || user?.role === 'Super Admin';

  const [updateOpen, setUpdateOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [followUpDate, setFollowUpDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [priority, setPriority] = useState('Hot');
  const [updateRemarks, setUpdateRemarks] = useState('');
  const [updateRecommendations, setUpdateRecommendations] = useState('');
  const [productsInterested, setProductsInterested] = useState<RenewalFollowUpLine[]>([]);
  const [updating, setUpdating] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLead, setHistoryLead] = useState<Lead | null>(null);
  const [history, setHistory] = useState<any[]>([]);

  const priorDcProducts = useMemo(
    () => renewProducts.filter((r) => r.isFromPreviousDc),
    [renewProducts],
  );
  const additionalProducts = useMemo(
    () => renewProducts.filter((r) => !r.isFromPreviousDc),
    [renewProducts],
  );

  const loadLeads = useCallback(async () => {
    if (!user?._id) return;
    try {
      const res = await apiService.get(`/leads?employee=${user._id}&lead_type=renewal&limit=500`);
      const all = Array.isArray(res) ? res : res?.data || [];
      const active = all.filter((l: Lead) => l.status !== 'Closed' && l.status !== 'Saved');
      setAllLeads(active);
      const uniqueZones = Array.from(new Set(active.map((l: Lead) => l.zone).filter(Boolean))) as string[];
      setZones(uniqueZones.sort());
    } catch {
      Alert.alert('Error', 'Failed to load renewal leads');
      setAllLeads([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?._id]);

  useEffect(() => {
    loadLeads();
    apiService
      .get('/products/active')
      .catch(() => apiService.get('/products'))
      .then((data) => {
        const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
        setProductNames(list.map((p: any) => p.productName || p.name).filter(Boolean));
      })
      .catch(() => {});
  }, [loadLeads]);

  useEffect(() => {
    let filtered = [...allLeads];
    if (zoneFilter && zoneFilter !== 'all') {
      filtered = filtered.filter((l) => l.zone?.toLowerCase().includes(zoneFilter.toLowerCase()));
    }
    if (mobileFilter) filtered = filtered.filter((l) => l.contact_mobile?.includes(mobileFilter));
    const words = schoolFilter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) {
      filtered = filtered.filter((l: any) => {
        const hay = [
          l.school_name, l.school_code, l.dc_code, l.contact_person, l.contact_mobile, l.zone, l.location,
          l.city, l.area, l.address, l.remarks, l.priority, l.status,
          ...(Array.isArray(l.products) ? l.products.map((p: any) => p?.product_name || p?.product) : []),
        ]
          .map((v) => String(v || ''))
          .join(' ')
          .toLowerCase();
        return words.every((w) => hay.includes(w));
      });
    }
    filtered.sort((a, b) => {
      const aT = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bT = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bT - aT;
    });
    setLeads(filtered);
  }, [allLeads, zoneFilter, schoolFilter, mobileFilter]);

  const runSchoolSearch = useCallback(async (q: string) => {
    const t = q.trim();
    if (t.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearchLoading(true);
    try {
      const res = await apiService.get(`/dc-orders/renewal-search?q=${encodeURIComponent(t)}&limit=25`);
      setSearchResults(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => runSchoolSearch(schoolQuery), 350);
    return () => clearTimeout(timer);
  }, [schoolQuery, runSchoolSearch]);

  const selectSchool = async (row: DcOrderRow) => {
    setSearchResults([]);
    setSchoolQuery(row.school_name || '');
    setSelectedSchool(row);
    setRenewProducts(buildRenewProductsFromSchool(row));
    setRenewContactPerson(row.contact_person || '');
    setRenewContactMobile(row.contact_mobile || '');
    setSchoolDetailLoading(true);
    try {
      const full = await apiService.get(`/dc-orders/${row._id}`);
      if (full?._id) {
        const merged = { ...row, ...full, products: full.products || row.products };
        setSelectedSchool(merged);
        setRenewProducts(buildRenewProductsFromSchool(merged));
        setRenewContactPerson(full.contact_person || row.contact_person || '');
        setRenewContactMobile(full.contact_mobile || row.contact_mobile || '');
      }
    } catch {
      Alert.alert('Note', 'Could not load full school record; using search summary.');
    } finally {
      setSchoolDetailLoading(false);
    }
  };

  const updateRenewProduct = (
    i: number,
    field: keyof RenewProductLine,
    value: string | number | boolean,
  ) => {
    setRenewProducts((p) => p.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)));
  };

  const removeRenewProduct = (i: number) => {
    setRenewProducts((p) => p.filter((_, idx) => idx !== i));
  };

  const submitRenewalLead = async () => {
    if (!selectedSchool?._id) {
      Alert.alert('Validation', 'Select an existing school from search');
      return;
    }
    if (!renewContactPerson.trim() || !renewContactMobile.trim()) {
      Alert.alert('Validation', 'Contact person and mobile are required');
      return;
    }
    const mobileError = phoneDigitsError(renewContactMobile, true);
    if (mobileError) {
      Alert.alert('Validation', mobileError);
      return;
    }
    const rows = renewProducts.filter((r) => r.product_name.trim());
    if (rows.length === 0) {
      Alert.alert('Validation', 'Add at least one product');
      return;
    }
    for (const r of rows) {
      if (r.option === 'not_renewed') {
        if (!String(r.reason || '').trim()) {
          Alert.alert('Validation', `Enter why ${r.product_name} was not renewed`);
          return;
        }
        continue;
      }
      const strength = Number(r.strength);
      const price = Number(r.unit_price);
      const pct = Number(r.renewal_pct);
      if (!(strength > 0) || !(price > 0) || !(pct >= 1 && pct <= 100)) {
        Alert.alert('Validation', `${r.product_name}: enter Strength, Price and Chance % (1 to 100)`);
        return;
      }
    }
    setCreatingRenewal(true);
    try {
      // GPS hit for the lead submit (spec 3.3): always sent; a failed capture is sent as such and shown.
      const { gps, warning } = await captureSubmitGps();
      await apiService.post('/leads/create', {
        gps,
        lead_type: 'renewal',
        school_id: selectedSchool._id,
        contact_person: renewContactPerson.trim(),
        contact_mobile: renewContactMobile.trim(),
        remarks: renewRemarks,
        recommendations: renewRecommendations,
        products: rows.map((r) =>
          r.option === 'not_renewed'
            ? {
                product_name: r.product_name.trim(),
                term: r.term || 'Term 1',
                renewal_option: r.option,
                not_interested_reason: String(r.reason || '').trim(),
                is_from_previous_dc: r.isFromPreviousDc,
              }
            : {
                product_name: r.product_name.trim(),
                quantity: Number(r.strength),
                strength: Number(r.strength),
                term: r.term || 'Term 1',
                unit_price: Number(r.unit_price),
                renewal_pct: Number(r.renewal_pct),
                renewal_option: r.option || 'cross_sale',
                is_from_previous_dc: r.isFromPreviousDc,
              },
        ),
      });
      Alert.alert('Success', warning ? `Renewal lead created.

${warning}` : 'Renewal lead created');
      setDueRefreshKey((key) => key + 1);
      setSelectedSchool(null);
      setSchoolQuery('');
      setRenewRemarks('');
      setRenewRecommendations('');
      setRenewProducts([emptyAdditionalLine()]);
      loadLeads();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to create renewal lead');
    } finally {
      setCreatingRenewal(false);
    }
  };

  const openUpdateModal = (lead: Lead) => {
    setSelectedLead(lead);
    setFollowUpDate(lead.follow_up_date ? new Date(lead.follow_up_date) : new Date());
    setPriority(lead.priority || 'Hot');
    setUpdateRemarks('');
    setUpdateRecommendations(lead.recommendations || '');
    const pi = Array.isArray(lead.products) ? lead.products.map(followUpLineFromLead) : [];
    setProductsInterested(pi.length ? pi : [newCrossSaleFollowUpLine()]);
    setUpdateOpen(true);
  };

  const updateInterestedProduct = (i: number, patch: Partial<RenewalFollowUpLine>) => {
    setProductsInterested((p) => p.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  };

  const setInterestedProductStatus = (i: number, status: string) => {
    setProductsInterested((p) => p.map((row, idx) => (idx === i ? withFollowUpStatus(row, status) : row)));
  };

  const handleUpdateLead = async () => {
    if (!selectedLead) return;
    if (!updateRemarks.trim()) {
      Alert.alert('Validation', 'Remarks is required');
      return;
    }
    const productRows = productsInterested.filter((p) => p.product_name?.trim());
    if (productRows.length === 0) {
      Alert.alert('Validation', 'Add at least one product');
      return;
    }
    const lineError = productRows.map(followUpLineError).find(Boolean);
    if (lineError) {
      Alert.alert('Validation', lineError);
      return;
    }
    setUpdating(true);
    try {
      await apiService.put(`/leads/${selectedLead._id}`, {
        follow_up_date: followUpDate.toISOString(),
        priority,
        remarks: updateRemarks,
        recommendations: updateRecommendations,
        productsInterested: productRows.map(followUpLinePayload),
      });
      Alert.alert('Success', 'Follow-up saved');
      setUpdateOpen(false);
      loadLeads();
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Failed to update');
    } finally {
      setUpdating(false);
    }
  };

  const openHistoryModal = async (lead: Lead) => {
    setHistoryLead(lead);
    setHistoryOpen(true);
    setHistory([]);
    try {
      const full = await apiService.get(`/leads/${lead._id}`);
      let historyData: any[] = Array.isArray(full?.updateHistory) ? [...full.updateHistory] : [];
      if (historyData.length === 0 && lead.createdAt) {
        historyData = [
          {
            remarks: lead.remarks || 'Renewal lead created',
            recommendations: lead.recommendations || '',
            priority: lead.priority || 'Warm',
            updatedAt: lead.createdAt,
            updatedBy: { name: 'System' },
          },
        ];
      }
      historyData.sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime(),
      );
      setHistory(historyData);
    } catch {
      Alert.alert('Error', 'Could not load history');
    }
  };

  /** Create form: Strength / Price / Chance for Renewed and Cross-Sale; the reason for Not Renewed. */
  const renderCreateLineFields = (row: RenewProductLine, i: number) => {
    const editable = !!selectedSchool;
    if (row.option === 'not_renewed') {
      return (
        <View>
          <WebLabel>Reason for not renewing *</WebLabel>
          <WebInput
            placeholder="e.g. Budget cut, moved to another vendor"
            value={row.reason || ''}
            onChangeText={(v) => updateRenewProduct(i, 'reason', v)}
            editable={editable}
          />
        </View>
      );
    }
    const num = (v?: number | '') => (v === '' || v == null ? '' : String(v));
    const set = (field: 'strength' | 'unit_price' | 'renewal_pct', v: string) =>
      updateRenewProduct(i, field, v === '' ? '' : Number(v) || '');
    return (
      <View style={styles.lineFields}>
        <View style={styles.lineField}>
          <WebLabel>Strength (students) *</WebLabel>
          <WebInput placeholder="e.g. 120" value={num(row.strength)} onChangeText={(v) => set('strength', v)} keyboardType="number-pad" editable={editable} />
        </View>
        <View style={styles.lineField}>
          <WebLabel>Price per student (₹) *</WebLabel>
          <WebInput placeholder="e.g. 1500" value={num(row.unit_price)} onChangeText={(v) => set('unit_price', v)} keyboardType="number-pad" editable={editable} />
        </View>
        <View style={styles.lineField}>
          <WebLabel>Chance (%) *</WebLabel>
          <WebInput placeholder="1 to 100" value={num(row.renewal_pct)} onChangeText={(v) => set('renewal_pct', v)} keyboardType="number-pad" editable={editable} />
        </View>
      </View>
    );
  };

  return (
    <ScreenShell
      title="Renewal Leads"
      subtitle="Existing schools only — search, minimal input, same pipeline as follow-ups"
      loading={loading}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        setDueRefreshKey((key) => key + 1);
        loadLeads();
      }}
    >
      <DueRenewalsCard
        refreshKey={dueRefreshKey}
        onStartRenewal={(row: DueRenewalRow) => {
          void selectSchool({ ...row, products: [] });
        }}
      />

      <RenewalSchoolsCard
        refreshKey={dueRefreshKey}
        onRenew={(row) => {
          // Opens the renewal lead form for this school, from the deal its products were bought on.
          void selectSchool({
            _id: row.renewalOrderId || row._id,
            school_name: row.school_name,
            school_code: row.school_code,
            contact_person: row.contact_person,
            contact_mobile: row.contact_mobile,
            zone: row.zone,
            area: row.area,
            city: row.city,
            products: [],
          } as DcOrderRow);
        }}
      />

      <PageSection title="Create renewal lead">
        <WebLabel>Search school (name or code)</WebLabel>
        <WebInput
          placeholder="Type at least 2 characters…"
          value={schoolQuery}
          onChangeText={(v) => {
            setSchoolQuery(v);
            if (!v) setSelectedSchool(null);
          }}
        />
        {searchLoading ? <Text style={styles.hint}>Searching…</Text> : null}
        {!selectedSchool &&
          searchResults.map((r) => (
            <TouchableOpacity key={r._id} style={styles.searchHit} onPress={() => selectSchool(r)}>
              <Text style={styles.searchName}>{r.school_name}</Text>
              <Text style={styles.hint}>
                Code: {schoolDisplayCode(r)} · {r.zone || '—'} · {r.contact_mobile || '—'}
              </Text>
            </TouchableOpacity>
          ))}

        {selectedSchool ? (
          <View style={styles.selectedBox}>
            <Text style={styles.selectedTitle}>Selected school</Text>
            {schoolDetailLoading ? <Text style={styles.hint}>Loading full record…</Text> : null}
            <InfoRow label="Name" value={selectedSchool.school_name} />
            <InfoRow label="Code" value={schoolDisplayCode(selectedSchool)} />
            <InfoRow label="Zone" value={optField(selectedSchool.zone)} />
            <InfoRow label="Address" value={optField(selectedSchool.address)} />
            <InfoRow label="Pincode" value={optField(selectedSchool.pincode)} />
            <InfoRow label="City" value={optField(selectedSchool.city)} />
            <InfoRow label="State" value={optField(selectedSchool.state)} />
            <InfoRow label="Region" value={optField(selectedSchool.region)} />
            <InfoRow label="Area" value={optField(selectedSchool.area)} />
            <InfoRow label="Location" value={optField(selectedSchool.location)} />
            <View style={{ marginTop: 6 }}>
              <Text style={styles.detailLabel}>Contract:</Text>
              <ContractEditor
                key={`${selectedSchool._id}-${selectedSchool.contract_end || ''}`}
                schoolId={selectedSchool._id}
                contract={selectedSchool}
                canEdit={isAdmin}
                onSaved={(saved) => {
                  setSelectedSchool((prev) => (prev ? ({ ...prev, ...saved } as DcOrderRow) : prev));
                  setDueRefreshKey((key) => key + 1);
                }}
              />
            </View>
          </View>
        ) : null}

        <WebLabel>Contact person (editable)</WebLabel>
        <WebInput
          placeholder="Contact person"
          value={renewContactPerson}
          onChangeText={setRenewContactPerson}
          editable={!!selectedSchool}
        />
        <WebLabel>Mobile (editable)</WebLabel>
        <WebInput
          value={renewContactMobile}
          onChangeText={(text) => setRenewContactMobile(sanitizePhoneDigits(text))}
          keyboardType="phone-pad"
          maxLength={15}
          placeholder="10 to 15 digits"
          editable={!!selectedSchool}
        />

        <View style={styles.infoBanner}>
          <Text style={styles.infoBannerText}>
            Renewed / Cross-Sale: Strength, Price and Chance %. Not Renewed: reason.
          </Text>
        </View>

        {selectedSchool && priorDcProducts.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.sectionLabel}>Previous DC products</Text>
            <Text style={styles.hint}>Products the school took last year. Choose what is expected this year.</Text>
            {renewProducts.map((row, i) =>
              !row.isFromPreviousDc ? null : (
                <View key={`prior-${i}`} style={styles.productRow}>
                  <Text style={styles.productLabel}>
                    {row.product_name}{' '}
                    <Text style={styles.hint}>({row.term})</Text>
                  </Text>
                  <View style={styles.optionRow}>
                    {RENEWAL_OPTIONS.map((o) => (
                      <TouchableOpacity
                        key={o.value}
                        style={[styles.optionChip, row.option === o.value && styles.optionChipOn]}
                        onPress={() => updateRenewProduct(i, 'option', o.value)}
                        disabled={!selectedSchool}
                      >
                        <Text style={[styles.optionText, row.option === o.value && styles.optionTextOn]}>{o.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {renderCreateLineFields(row, i)}
                  <WebButton
                    title="Remove"
                    variant="outline"
                    onPress={() => removeRenewProduct(i)}
                    disabled={!selectedSchool}
                  />
                </View>
              ),
            )}
          </View>
        ) : null}

        <View style={styles.block}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionLabel}>Additional products (Cross-Sale)</Text>
            <WebButton
              title="Add product"
              variant="outline"
              onPress={() => setRenewProducts((p) => [...p, emptyAdditionalLine()])}
              disabled={!selectedSchool}
            />
          </View>
          {renewProducts.map((row, i) =>
            row.isFromPreviousDc ? null : (
              <View key={`new-${i}`} style={styles.productRow}>
                <WebSelect
                  label="Product"
                  value={row.product_name}
                  onValueChange={(v) => updateRenewProduct(i, 'product_name', v)}
                  items={productNames.map((n) => ({ label: n, value: n }))}
                  placeholder="Product"
                />
                <WebSelect
                  label="Term"
                  value={row.term}
                  onValueChange={(v) => updateRenewProduct(i, 'term', v)}
                  items={TERMS}
                />
                {renderCreateLineFields(row, i)}
                {additionalProducts.length > 1 || priorDcProducts.length > 0 ? (
                  <WebButton
                    title="Remove"
                    variant="outline"
                    onPress={() => removeRenewProduct(i)}
                    disabled={!selectedSchool}
                  />
                ) : null}
              </View>
            ),
          )}
          {selectedSchool && additionalProducts.length === 0 && priorDcProducts.length > 0 ? (
            <Text style={styles.hint}>Use Add product for a product the school did not take last year.</Text>
          ) : null}
        </View>

        <WebLabel>Notes</WebLabel>
        <WebInput
          placeholder="Optional context for this renewal…"
          value={renewRemarks}
          onChangeText={setRenewRemarks}
          multiline
          style={{ minHeight: 60 }}
          editable={!!selectedSchool}
        />
        <WebLabel>Recommendations</WebLabel>
        <WebInput
          placeholder="Renewal recommendations for this school…"
          value={renewRecommendations}
          onChangeText={setRenewRecommendations}
          multiline
          style={{ minHeight: 60 }}
          editable={!!selectedSchool}
        />
        <WebButton
          title={creatingRenewal ? 'Saving…' : 'Submit renewal lead'}
          onPress={submitRenewalLead}
          loading={creatingRenewal}
          disabled={!selectedSchool || creatingRenewal}
        />
        <WebButton
          title="New school? Use Add Lead"
          variant="outline"
          onPress={() => navigateRoot('LeadAdd')}
        />
      </PageSection>

      <SectionTitle>{`Active leads (${leads.length})`}</SectionTitle>
      <WebInput
        placeholder="Search school, code, mobile, contact, town, product…"
        value={schoolFilter}
        onChangeText={setSchoolFilter}
      />
      <View style={styles.filterRow}>
        <View style={{ flex: 1 }}>
          <WebSelect
            value={zoneFilter}
            onValueChange={setZoneFilter}
            placeholder="All Zones"
            items={[
              { label: 'All Zones', value: 'all' },
              ...zones.map((z) => ({ label: z, value: z })),
            ]}
          />
        </View>
        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadLeads();
          }}
        >
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      {leads.map((lead) => {
        const followUpPast =
          lead.follow_up_date && new Date(lead.follow_up_date).getTime() < Date.now();
        return (
          <Card key={lead._id}>
            <CardTitle
              title={lead.school_name || '—'}
              subtitle={`Code: ${leadSchoolCode(lead)}`}
              badge="Renewal"
              tone="success"
            />
            <InfoRow label="Location" value={lead.location || undefined} />
            <InfoRow label="Contact" value={lead.contact_person || undefined} />
            <InfoRow label="Mobile" value={lead.contact_mobile || undefined} phone />
            <InfoRow
              label="Priority"
              value={<Badge label={lead.priority || 'Warm'} tone={renewalPriorityTone(lead.priority)} />}
            />
            <InfoRow label="Status" value={lead.status || undefined} />
            <InfoRow
              label="Follow up"
              value={
                lead.follow_up_date ? (
                  <Text style={[styles.metaLine, followUpPast ? styles.overdue : null]}>
                    {new Date(lead.follow_up_date).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}
                  </Text>
                ) : undefined
              }
            />
            <InfoRow label="Remarks" value={lead.remarks || undefined} />
            <InfoRow label="Recommend." value={lead.recommendations || undefined} />
            {Array.isArray(lead.products) && lead.products.length > 0 ? (
              <View style={styles.productChips}>
                {lead.products.map((p: any, idx: number) => {
                  const name = p.product_name || p.product || 'Product';
                  const meta = formatRenewalProductMeta(p);
                  return (
                    <View key={idx} style={styles.productChip}>
                      <Text style={styles.productChipText}>
                        {name}
                        {meta ? ` · ${meta}` : ''}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : null}

            <ActionRow>
              <TouchableOpacity style={[styles.actBtn, styles.actPrimary]} onPress={() => openUpdateModal(lead)}>
                <Text style={styles.actPrimaryText}>Create Follow-up</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actBtn} onPress={() => navigateRoot('LeadEdit', { id: lead._id })}>
                <Text style={styles.actText}>Edit Details</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.actBtn} onPress={() => openHistoryModal(lead)}>
                <Text style={styles.actText}>View History</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actBtn, styles.actSuccess]} onPress={() => navigateRoot('LeadClose', { id: lead._id })}>
                <Text style={styles.actPrimaryText}>Close Lead</Text>
              </TouchableOpacity>
            </ActionRow>
          </Card>
        );
      })}
      {leads.length === 0 ? (
        <EmptyState
          icon="🔁"
          title="No renewal leads"
          message={
            allLeads.length === 0
              ? 'No active renewal leads. Create one above or check Closed in reports.'
              : 'No leads match filters.'
          }
        />
      ) : null}

      <Modal visible={updateOpen} animationType="slide" transparent onRequestClose={() => setUpdateOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalBox} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>Create Follow-up</Text>
            <Text style={styles.hint}>Log the renewal follow-up for this school</Text>
            <TouchableOpacity onPress={() => setShowDatePicker(true)}>
              <Text style={styles.dateBtn}>
                Follow-up date *: {followUpDate.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}
              </Text>
            </TouchableOpacity>
            {showDatePicker ? (
              <DateTimePicker
                value={followUpDate}
                mode="date"
                minimumDate={new Date(new Date().setHours(0, 0, 0, 0))}
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={(_, d) => {
                  setShowDatePicker(Platform.OS === 'ios');
                  if (d) setFollowUpDate(d);
                }}
              />
            ) : null}
            <WebSelect label="Priority *" value={priority} onValueChange={setPriority} items={PRIORITIES} />

            <View style={styles.rowBetween}>
              <Text style={styles.sectionLabel}>Products interested *</Text>
              <WebButton
                title="Add"
                variant="outline"
                onPress={() => setProductsInterested((p) => [...p, newCrossSaleFollowUpLine()])}
              />
            </View>
            <Text style={styles.hint}>
              Mark each of last year's products Renewed or Not Renewed (or Hot / Warm / Visit Again while still
              discussing). Renewed needs Strength and Price; Hot and Warm also need Chance %; Not Renewed needs the
              reason. Products added here are Cross-Sale.
            </Text>
            {productsInterested.map((row, i) => {
              const priced = isPricedStatus(row.status);
              return (
                <View key={`up-${i}`} style={styles.productRow}>
                  {row.isFromPreviousDc ? (
                    <Text style={styles.productLabel}>
                      {row.product_name} <Text style={styles.priorTag}>(Renewal)</Text>
                    </Text>
                  ) : (
                    <WebSelect
                      label="Product (Cross-Sale)"
                      value={row.product_name}
                      onValueChange={(v) => updateInterestedProduct(i, { product_name: v })}
                      items={productNames.map((n) => ({ label: n, value: n }))}
                      placeholder="Product"
                    />
                  )}
                  <WebSelect
                    label="Status *"
                    value={row.status}
                    onValueChange={(v) => setInterestedProductStatus(i, v)}
                    items={followUpStatusOptions(row).map((st) => ({ label: st, value: st }))}
                    placeholder="Select status"
                  />
                  <WebSelect
                    label="Term"
                    value={row.term}
                    onValueChange={(v) => updateInterestedProduct(i, { term: v })}
                    items={TERMS}
                  />
                  {priced ? (
                    <View style={styles.productRowInline}>
                      <View style={styles.numField}>
                        <WebLabel>Strength *</WebLabel>
                        <WebInput
                          placeholder="—"
                          value={row.strength === '' ? '' : String(row.strength)}
                          onChangeText={(v) => updateInterestedProduct(i, { strength: Number(v) || '' })}
                          keyboardType="number-pad"
                        />
                      </View>
                      <View style={styles.numField}>
                        <WebLabel>Price (₹) *</WebLabel>
                        <WebInput
                          placeholder="—"
                          value={row.unit_price === '' ? '' : String(row.unit_price)}
                          onChangeText={(v) => updateInterestedProduct(i, { unit_price: Number(v) || '' })}
                          keyboardType="number-pad"
                        />
                      </View>
                      <View style={styles.numField}>
                        <WebLabel>{row.status === 'Renewed' ? 'Chance %' : 'Chance % *'}</WebLabel>
                        <WebInput
                          placeholder="%"
                          value={row.chance === '' ? '' : String(row.chance)}
                          onChangeText={(v) =>
                            updateInterestedProduct(i, { chance: Math.min(100, Number(v) || 0) || '' })
                          }
                          keyboardType="number-pad"
                          editable={row.status !== 'Renewed'}
                        />
                      </View>
                    </View>
                  ) : null}
                  {isDroppedStatus(row.status) ? (
                    <>
                      <WebLabel>{row.status === 'Not Renewed' ? 'Reason not renewed *' : 'Reason not interested *'}</WebLabel>
                      <WebInput
                        placeholder="Reason"
                        value={row.reason}
                        onChangeText={(v) => updateInterestedProduct(i, { reason: v })}
                      />
                    </>
                  ) : null}
                  <WebButton
                    title="Remove"
                    variant="outline"
                    onPress={() => setProductsInterested((p) => p.filter((_, idx) => idx !== i))}
                  />
                </View>
              );
            })}

            <WebLabel>Recommendations</WebLabel>
            <WebInput
              placeholder="Renewal recommendations for this school…"
              value={updateRecommendations}
              onChangeText={setUpdateRecommendations}
              multiline
              style={{ minHeight: 70 }}
            />
            <WebLabel>Remarks *</WebLabel>
            <WebInput
              placeholder="Interaction notes for this renewal…"
              value={updateRemarks}
              onChangeText={setUpdateRemarks}
              multiline
              style={{ minHeight: 70 }}
            />
            <View style={styles.modalFooter}>
              <WebButton title="Cancel" variant="outline" onPress={() => setUpdateOpen(false)} />
              <WebButton
                title={updating ? 'Saving…' : 'Create Follow-up'}
                onPress={handleUpdateLead}
                loading={updating}
              />
            </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={historyOpen} animationType="slide" transparent onRequestClose={() => setHistoryOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalBox}>
            <Text style={styles.modalTitle}>Update history</Text>
            <Text style={styles.hint}>{historyLead?.school_name}</Text>
            {history.length === 0 ? <Text style={styles.hint}>No history entries.</Text> : null}
            {history.map((h, i) => (
              <View key={i} style={styles.historyItem}>
                <Text style={styles.historyDate}>
                  {h.updatedAt ? new Date(h.updatedAt).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : '—'}
                </Text>
                {h.priority ? <Text>Priority: {h.priority}</Text> : null}
                {h.recommendations ? (
                  <Text style={styles.metaLine}>
                    <Text style={styles.detailLabel}>Recommendations: </Text>
                    {h.recommendations}
                  </Text>
                ) : null}
                {h.remarks ? <Text style={{ marginTop: 4 }}>{h.remarks}</Text> : null}
                {h.follow_up_date ? (
                  <Text style={styles.hint}>
                    Next: {new Date(h.follow_up_date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  </Text>
                ) : null}
                {Array.isArray(h.productsInterested) && h.productsInterested.length > 0
                  ? h.productsInterested.map((p: any, j: number) => {
                      const name = p.product_name || p.product || 'Product';
                      const term = p.term ? ` (${p.term})` : '';
                      const meta = formatRenewalProductMeta(p);
                      return (
                        <Text key={j} style={styles.hint}>
                          {name}
                          {term}
                          {meta ? ` — ${meta}` : ''}
                        </Text>
                      );
                    })
                  : null}
              </View>
            ))}
            <WebButton title="Close" onPress={() => setHistoryOpen(false)} />
          </ScrollView>
        </View>
      </Modal>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  infoBanner: {
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginVertical: 8,
  },
  infoBannerText: { fontSize: 13, color: colors.accentForeground, lineHeight: 18 },
  hint: { fontSize: 13, color: colors.textTertiary, marginTop: 4 },
  filterRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  refreshBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundLight,
    justifyContent: 'center',
  },
  refreshText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  actBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundLight,
    minWidth: '47%',
    flexGrow: 1,
    alignItems: 'center',
  },
  actPrimary: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  actSuccess: { backgroundColor: colors.success, borderColor: colors.success },
  actText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  actPrimaryText: { fontSize: 14, fontWeight: '700', color: colors.primaryForeground },
  block: { marginTop: 8, marginBottom: 8 },
  sectionLabel: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 4 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  productRowInline: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  numField: { width: 100 },
  searchHit: { paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  searchName: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  selectedBox: {
    padding: 12,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginVertical: 8,
  },
  selectedTitle: { fontSize: 13, fontWeight: '700', color: colors.success, marginBottom: 6, textTransform: 'uppercase' },
  detailLine: { fontSize: 13, color: colors.textPrimary, marginTop: 2 },
  detailLabel: { color: colors.textSecondary },
  productRow: {
    marginVertical: 6,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  productLabel: { fontWeight: '500', marginBottom: 4, color: colors.textPrimary },
  priorTag: { color: '#15803D', fontWeight: '500', fontSize: 12 },
  leadCard: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 10,
  },
  leadHeader: { gap: 4 },
  leadTitleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  leadTitle: { fontSize: 17, fontWeight: '700', color: '#15803D' },
  renewalBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  renewalBadgeText: { fontSize: 11, fontWeight: '600', color: '#166534' },
  codeText: { fontSize: 12, color: colors.textSecondary, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  metaGrid: { gap: 4 },
  metaLine: { fontSize: 13, color: colors.textPrimary },
  overdue: { color: colors.error, fontWeight: '600' },
  priorityRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  priorityChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  priorityChipText: { fontSize: 12, fontWeight: '600' },
  productChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  productChip: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  productChipText: { fontSize: 12, color: '#065F46' },
  leadActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalBox: {
    backgroundColor: colors.backgroundLight,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    maxHeight: '92%',
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: 4 },
  modalFooter: { flexDirection: 'row', gap: 12, marginTop: 16, marginBottom: 24 },
  dateBtn: {
    color: colors.textPrimary,
    fontSize: 15,
    marginVertical: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    borderRadius: 10,
    overflow: 'hidden',
  },
  historyItem: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  historyDate: { fontWeight: '600', marginBottom: 4 },
  lineFields: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  lineField: { flexGrow: 1, flexBasis: 140, minWidth: 140 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 6 },
  optionChip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.backgroundLight },
  optionChipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  optionText: { fontSize: 13, color: colors.textPrimary },
  optionTextOn: { color: colors.textLight, fontWeight: '600' },
});
