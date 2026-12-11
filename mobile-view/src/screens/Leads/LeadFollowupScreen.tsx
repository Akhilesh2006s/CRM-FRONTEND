import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chanceForStatus } from '../../lib/crm/leadProductRules';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Modal,
  Platform,
} from 'react-native';
import DateTimePicker from '../../ui/SafeDateTimePicker';
import { colors } from '../../theme/colors';
import { typography } from '../../theme/typography';
import { apiService } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import MessageBanner from '../../components/MessageBanner';
import ScreenShell from '../../ui/ScreenShell';
import { WebInput, WebSelect } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, ActionRow, EmptyState, toneFor, type Tone } from '../../ui/Kit';
import { navigateRoot } from '../../navigation/navigationRef';
import SchoolVisitActions, {
  useFieldDay,
  sameSchool,
  fieldPermissionStateOf,
  fieldApprovalWaitingText,
  fieldApprovalRejectedText,
  openFieldDay,
  confirmSchoolCheckIn,
  FieldApprovalRequestModal,
  FIELD_APPROVAL_LABELS,
  type VisitSchool,
} from '../../components/SchoolVisitActions';
import {
  DROPPED_LINE_STATUSES,
  PRICED_LINE_STATUSES,
  isFollowUpProductLineComplete,
  leadProductsToInterestedRows,
  groupInterestedRowsForDisplay,
  lineDetailLabel,
  normalizeLeadProductLineStatus,
  type LeadProductInterestedRow,
} from '../../lib/crm/leadProductsInterested';

import { ymdToDmy } from '../../utils/dateFormat';
const DEAL_PRODUCT_STATUS_ORDER = ['Hot', 'Warm', 'Visit Again', 'Yet to Visit', 'Not Interested'] as const;
const ALL_FOLLOWUP_STATUSES = ['Hot', 'Warm', 'Visit Again', 'Yet to Visit', 'Not Interested'] as const;
/** Last year's product on a renewal: renewed, not renewed, or still being discussed. */
/** Previously purchased products: Renewal / Not Renewal (API: Renewed / Not Renewed). */
const RENEWAL_LINE_STATUSES = ['Renewed', 'Not Renewed'] as const;
const CROSS_SALE_LINE_STATUSES = ['Hot', 'Warm'] as const;
const STATUS_LABELS: Record<string, string> = {
  Renewed: 'Renewal',
  'Not Renewed': 'Not Renewal',
  Hot: 'Hot',
  Warm: 'Warm',
};

type ProductInterested = LeadProductInterestedRow & {
  /** Status already saved on the lead. Follow-up choices are based on this, not the value being edited. */
  savedStatus: string;
};

function todayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Align product-line enums across Lead/DcOrder schemas (same as web follow-up page). */
function normalizeProductLineStatus(status?: string): string {
  const s = (status || '').trim();
  if (s === 'Management Not Met' || s === 'Not Met Management') return 'Yet to Visit';
  // For deal priority a renewed product counts as Hot, a not-renewed one as Not Interested.
  if (s === 'Renewed') return 'Hot';
  if (s === 'Not Renewed') return 'Not Interested';
  return s;
}

function followUpStatusOptions(_savedStatus?: string, saleType?: string): string[] {
  if (saleType === 'renewal') return [...RENEWAL_LINE_STATUSES];
  if (saleType === 'cross_sale') return [...CROSS_SALE_LINE_STATUSES];
  return [...CROSS_SALE_LINE_STATUSES];
}

function deriveLeadPriorityFromDealProducts(products: { status?: string }[]): string | null {
  let best = '';
  let bestIdx: number = DEAL_PRODUCT_STATUS_ORDER.length;
  for (const p of products) {
    const st = normalizeProductLineStatus(p.status);
    const i = (DEAL_PRODUCT_STATUS_ORDER as readonly string[]).indexOf(st);
    if (i !== -1 && i < bestIdx) {
      bestIdx = i;
      best = st;
    }
  }
  return best || null;
}

/**
 * Overall lead status: follows the product statuses whenever products exist (any Hot -> Hot, else
 * any Warm -> Warm, else Visit Again, Yet to Visit, Not Interested). lead_status is only the
 * school-level Hot/Warm/Cold mirror (default Cold), so it never overrides the products.
 */
function displayLeadDealPriority(lead: {
  priority?: string;
  lead_status?: string;
  products?: { status?: string }[];
}): string {
  if (Array.isArray(lead.products) && lead.products.length > 0) {
    const derived = deriveLeadPriorityFromDealProducts(lead.products);
    if (derived) return derived;
  }
  const storedPriority = (lead.priority || '').trim();
  if (storedPriority) return storedPriority;
  const schoolLeadStatus = (lead.lead_status || '').trim();
  if (schoolLeadStatus) return schoolLeadStatus;
  return 'Yet to Visit';
}

function assigneeFromRecord(record: any): { id: string; name: string } {
  const candidates = [record?.assigned_to, record?.managed_by, record?.createdBy];
  for (const value of candidates) {
    if (!value) continue;
    if (typeof value === 'string' && value.trim()) return { id: value.trim(), name: '' };
    if (typeof value === 'object' && value._id) {
      return { id: String(value._id), name: String(value.name || '').trim() };
    }
  }
  return { id: '', name: '' };
}

/** Statuses that mean the school is already a client / in DC flow — not open follow-up leads (web list). */
const CONVERTED_OR_CLOSED_STATUSES = new Set([
  'saved', 'completed', 'closed', 'converted', 'client',
  'in_transit', 'dc_requested', 'dc_accepted', 'dc_approved', 'dc_sent_to_senior',
]);

function isOpenFollowUpLead(lead: any): boolean {
  const status = String(lead?.status || '').trim().toLowerCase();
  if (!status) return true;
  if (CONVERTED_OR_CLOSED_STATUSES.has(status)) return false;
  return status === 'pending' || status === 'processing';
}

function formatDateOnly(dateString?: string) {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return '—';
  }
}

function followUpDateToIso(dateStr: string): string {
  // Noon local avoids UTC midnight showing as 5:30 AM IST
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toISOString();
}

function isFollowUpDateOverdue(dateString?: string): boolean {
  if (!dateString) return false;
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return false;
    const today = new Date();
    const dayOnly = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return dayOnly.getTime() < todayOnly.getTime();
  } catch {
    return false;
  }
}

/** Town / area for the card: the picked area, else city, else location, else the address's first part, else pincode. */
function leadTown(lead: any): string {
  const firstPart = String(lead?.address || '').split(',')[0].trim();
  return String(lead?.area || lead?.city || lead?.location || firstPart || lead?.pincode || '').trim();
}

/** Products as a table: Product, Chance %, Status — one row each. */
function ProductStatusTable({ rows }: { rows: { name: string; chance?: string | number; status?: string; detail?: string }[] }) {
  return (
    <View style={styles.pTable}>
      <View style={[styles.pRow, styles.pHead]}>
        <Text style={[styles.pCellName, styles.pHeadText]}>Product</Text>
        <Text style={[styles.pCellPct, styles.pHeadText]}>Chance %</Text>
        <Text style={[styles.pCellStatus, styles.pHeadText]}>Status</Text>
      </View>
      {rows.map((r, i) => (
        <View key={`${r.name}-${i}`} style={[styles.pRow, i === rows.length - 1 && styles.pRowLast]}>
          <View style={styles.pCellName}>
            <Text style={styles.pName}>{r.name}</Text>
            {r.detail ? <Text style={styles.pDetail}>{r.detail}</Text> : null}
          </View>
          <Text style={styles.pCellPct}>{Number(r.chance) > 0 ? `${r.chance}%` : '—'}</Text>
          <Text style={[styles.pCellStatus, styles.pStatus]}>{r.status || '—'}</Text>
        </View>
      ))}
    </View>
  );
}

/** One search box: school, code, mobile, contact person, zone, town or BDE. */
const leadMatches = (l: any, query: string) => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [
    l.school_name, l.school_code, l.contact_mobile, l.contact_mobile2, l.contact_person, l.contact_person2,
    l.zone, l.location, l.town, l.city, l.area, l.address, l.assignedToName, l.assigned_to?.name, l.createdBy?.name,
    l.remarks,
    ...(Array.isArray(l.products) ? l.products.map((p: any) => p?.product_name) : []),
    ...(Array.isArray(l.productsInterested) ? l.productsInterested.map((p: any) => p?.product_name) : []),
  ]
    .map((v) => String(v || ''))
    .join(' ')
    .toLowerCase();
  return words.every((w) => hay.includes(w));
};

function priorityTone(p?: string): Tone {
  const s = String(p || '').toLowerCase();
  if (s === 'hot') return 'error';
  if (s === 'warm') return 'warning';
  // Yet to Visit / Visit Again / Not Interested / Cold: neutral grey badge.
  if (s === 'cold' || s === 'yet to visit' || s === 'visit again' || s === 'not interested' || s === 'not met management') return 'neutral';
  return toneFor(p);
}

export default function LeadFollowupScreen({ navigation, route }: any) {
  // Bottom sheets stay above the phone's navigation bar.
  const sheetBottom = useSafeAreaInsets().bottom;
  const { user } = useAuth();
  const fieldDay = useFieldDay();
  const seesAllFollowups =
    user?.role === 'Super Admin' || Boolean((user as any)?.isSuperAdmin);
  const [allLeads, setAllLeads] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [zones, setZones] = useState<string[]>([]);
  const [zoneFilter, setZoneFilter] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('');
  const [schoolCodeFilter, setSchoolCodeFilter] = useState('');
  const [mobileFilter, setMobileFilter] = useState('');
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [bdeOptions, setBdeOptions] = useState<{ _id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [autoOpenedLeadId, setAutoOpenedLeadId] = useState('');
  /** School whose "Request field work approval" form is open (from the locked follow-up buttons). */
  const [approvalSchool, setApprovalSchool] = useState<VisitSchool | null>(null);

  /**
   * Create Follow-up / Edit Lead need a check-in at this school. Say exactly what is missing for
   * today (Start Day, field work approval, or the check-in itself) and offer that action.
   */
  const explainCheckInLock = (school: VisitSchool) => {
    const day = fieldDay.day;
    const state = fieldPermissionStateOf(day);
    if (!day || state === 'no_day') {
      Alert.alert('Start Day first', 'Start your day, then check in at this school to create a follow-up or edit the lead. You can view the history any time.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Start Day', onPress: openFieldDay },
      ]);
      return;
    }
    if (state === 'pending') {
      Alert.alert('Waiting for field work approval', `${fieldApprovalWaitingText(day)} After approval, check in at this school to create a follow-up or edit the lead.`);
      return;
    }
    if (state === 'required' || state === 'rejected') {
      Alert.alert(
        'Field work approval needed',
        `${state === 'rejected' ? fieldApprovalRejectedText(day) : 'You started the day at the office.'} Request field work approval, then check in at this school to create a follow-up or edit the lead.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: FIELD_APPROVAL_LABELS.request, onPress: () => setApprovalSchool(school) },
        ],
      );
      return;
    }
    if (day.openVisit) {
      Alert.alert('Check out first', `You are checked in at ${day.openVisit.schoolName}. Check out there first, then check in at this school.`);
      return;
    }
    Alert.alert('Check in first', 'Check in at this school to create a follow-up or edit the lead. You can view the history any time.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Check In',
        onPress: () => confirmSchoolCheckIn(school, fieldDay.reload),
      },
    ]);
  };
  const [showFollowUpDatePicker, setShowFollowUpDatePicker] = useState(false);
  const [selectedLead, setSelectedLead] = useState<any>(null);
  const [historyLead, setHistoryLead] = useState<any>(null);
  /** History entries (by index) whose product table is expanded. */
  const [openHistoryProducts, setOpenHistoryProducts] = useState<Set<number>>(() => new Set());
  /** Lead ids whose product list is expanded (collapsed by default). */
  const [expandedLeads, setExpandedLeads] = useState<Set<string>>(() => new Set());
  const toggleProducts = (id: string) =>
    setExpandedLeads((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [history, setHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [productNames, setProductNames] = useState<string[]>([]);
  const [updateForm, setUpdateForm] = useState({
    follow_up_date: '',
    remarks: '',
    productsInterested: [] as ProductInterested[],
  });
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    loadLeads();
    loadProductCatalog();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [allLeads, zoneFilter, schoolFilter, schoolCodeFilter, mobileFilter, employeeFilter]);

  useEffect(() => {
    if (!seesAllFollowups) return;
    const roles = ['Executive', 'Sales BDE', 'Employee', 'BDE'];
    Promise.all(
      roles.map((role) =>
        apiService.get(`/employees?isActive=true&role=${encodeURIComponent(role)}`).catch(() => []),
      ),
    ).then((batches) => {
      const seen = new Set<string>();
      const list: { _id: string; name: string }[] = [];
      for (const batch of batches) {
        const rows = Array.isArray(batch) ? batch : batch?.data || [];
        for (const u of Array.isArray(rows) ? rows : []) {
          const id = String(u?._id || u?.id || '');
          const name = String(u?.name || '').trim();
          if (!id || !name || seen.has(id)) continue;
          seen.add(id);
          list.push({ _id: id, name });
        }
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      setBdeOptions(list);
    });
  }, [seesAllFollowups]);

  const loadProductCatalog = async () => {
    try {
      const data = await apiService.get('/products/active');
      const list = Array.isArray(data) ? data : data?.data || [];
      const names: string[] = list
        .map((p: any) => (typeof p === 'string' ? p : p.productName || ''))
        .map((n: string) => String(n).trim())
        .filter(Boolean);
      setProductNames([...new Set(names)]);
    } catch {
      setProductNames([]);
    }
  };

  const loadLeads = async () => {
    try {
      setLoading(true);
      if (!user?._id) {
        Alert.alert('Error', 'User not found');
        return;
      }

      const leadsQuery = seesAllFollowups
        ? '/leads?pipeline=followup&limit=500'
        : `/leads?employee=${user._id}&pipeline=followup&limit=500`;
      const ordersQuery = seesAllFollowups
        ? '/dc-orders?pipeline=followup&limit=500'
        : `/dc-orders?assigned_to=${user._id}&pipeline=followup&limit=500`;
      const [leadsResponse, dcOrdersResponse] = await Promise.all([
        apiService.get(leadsQuery).catch(() => []),
        apiService.get(ordersQuery).catch(() => []),
      ]);

      const allData = Array.isArray(leadsResponse) ? leadsResponse : leadsResponse?.data || [];
      const dcOrders: any[] = Array.isArray(dcOrdersResponse)
        ? dcOrdersResponse
        : dcOrdersResponse?.data || [];

      const activeLeads = (Array.isArray(allData) ? allData : [])
        .filter((lead: any) => isOpenFollowUpLead(lead))
        .map((lead: any) => {
          // School code from the lead, else from the matching DcOrder (same school + mobile).
          let schoolCode = lead.school_code || lead.schoolCode;
          if (!schoolCode && dcOrders.length > 0) {
            const match = dcOrders.find((order: any) => {
              const schoolMatch =
                (order.school_name || '').toLowerCase().trim() ===
                (lead.school_name || '').toLowerCase().trim();
              const mobileMatch =
                (order.contact_mobile || '').trim() === (lead.contact_mobile || '').trim();
              return schoolMatch && mobileMatch && (order.school_code || order.dc_code);
            });
            if (match) schoolCode = match.school_code || match.dc_code;
          }
          const assignee = assigneeFromRecord(lead);
          return {
            ...lead,
            school_code: schoolCode,
            assignedToId: assignee.id,
            assignedToName: assignee.name,
          };
        });

      const leadsFromOrders: any[] = dcOrders
        .filter((order: any) => isOpenFollowUpLead(order))
        .map((order: any) => {
          const assignee = assigneeFromRecord(order);
          return {
            _id: order._id,
            school_name: order.school_name,
            school_code: order.school_code,
            contact_person: order.contact_person,
            contact_mobile: order.contact_mobile,
            zone: order.zone,
            status: order.status,
            follow_up_date: order.follow_up_date || order.estimated_delivery_date,
            location: order.location,
            city: order.city,
            area: order.area,
            address: order.address,
            pincode: order.pincode,
            strength: order.strength,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
            remarks: order.remarks,
            school_type: order.school_type,
            products: Array.isArray(order.products) ? order.products : undefined,
            lead_status: order.lead_status,
            priority: order.priority,
            isChain: order.isChain === true,
            assignedToId: assignee.id,
            assignedToName: assignee.name,
            sourceType: 'dc-order',
          };
        });

      const combinedLeads = [...activeLeads, ...leadsFromOrders];
      const followUpLeads = combinedLeads.filter((lead: any) => isOpenFollowUpLead(lead));

      const uniqueLeads = followUpLeads.filter(
        (lead, index, self) => index === self.findIndex((l) => l._id === lead._id)
      );

      setAllLeads(uniqueLeads);
      const uniqueZones = Array.from(
        new Set(uniqueLeads.map((l) => l.zone).filter(Boolean))
      ) as string[];
      setZones(uniqueZones.sort());
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to load follow-up leads');
      setAllLeads([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const applyFilters = () => {
    let filtered = [...allLeads];
    if (schoolFilter.trim()) {
      filtered = filtered.filter((l) => leadMatches(l, schoolFilter));
    }
    if (employeeFilter) {
      filtered = filtered.filter((l) => l.assignedToId === employeeFilter);
    }
    filtered.sort((a, b) => {
      // Newest leads first everywhere
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    });
    setLeads(filtered);
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadLeads();
  };

  const openUpdateModal = (lead: any) => {
    setSelectedLead(lead);
    setModalError(null);
    setUpdateForm({
      follow_up_date: '',
      remarks: '',
      productsInterested: leadProductsToInterestedRows(lead).map((row) => {
        const renewal =
          row.sale_type === 'renewal'
            ? ['Renewed', 'Not Renewed']
            : row.sale_type === 'cross_sale'
              ? ['Hot', 'Warm']
              : null;
        const raw =
          row.sale_type === 'renewal'
            ? row.status || 'Renewed'
            : normalizeProductLineStatus(row.status) || row.status || 'Warm';
        const savedStatus = renewal && !renewal.includes(raw) ? renewal[0] : raw;
        return { ...row, status: savedStatus, savedStatus };
      }),
    });
    setShowUpdateModal(true);
  };

  // Clients → Renewal: open follow-up for the selected school’s renewal lead.
  useEffect(() => {
    const leadId = String(route?.params?.leadId || '').trim();
    const shouldOpen = String(route?.params?.open || '') === '1';
    if (!leadId || !shouldOpen || loading || autoOpenedLeadId === leadId) return;
    const openLead = async () => {
      try {
        const fromList = allLeads.find((lead) => String(lead._id) === leadId);
        const lead = fromList || (await apiService.get(`/leads/${leadId}`));
        if (!lead?._id) {
          Alert.alert('Not found', 'Renewal lead not found on Lead page.');
          return;
        }
        openUpdateModal({ ...lead, sourceType: lead.sourceType || 'lead' });
        setAutoOpenedLeadId(leadId);
        navigation?.setParams?.({ leadId: undefined, open: undefined });
      } catch (e: any) {
        Alert.alert('Error', e?.response?.data?.message || e?.message || 'Could not open the renewal lead.');
      }
    };
    void openLead();
  }, [route?.params?.leadId, route?.params?.open, loading, allLeads, autoOpenedLeadId]);

  const closeUpdateModal = () => {
    setShowUpdateModal(false);
    setSelectedLead(null);
    setModalError(null);
    setUpdateForm({
      follow_up_date: '',
      remarks: '',
      productsInterested: [],
    });
  };

  const clearMessages = () => {
    setSuccessMessage(null);
    setErrorMessage(null);
  };

  /** Renewal schools: add a product the school did not buy last year (Cross-Sale). */
  const addCrossSaleProduct = () => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: [
        ...prev.productsInterested,
        {
          product_name: '',
          term: 'Term 1',
          status: 'Warm',
          savedStatus: '',
          strength: '',
          unit_price: '',
          chance: '',
          not_interested_reason: '',
          sale_type: 'cross_sale',
        },
      ],
    }));
  };

  const updateInterestedProduct = (
    index: number,
    field: keyof ProductInterested,
    value: string | number | boolean
  ) => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: prev.productsInterested.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      ),
    }));
  };

  /** Status change clears fields that do not apply (same rules as the web follow-up). */
  const changeInterestedStatus = (index: number, v: string) => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: prev.productsInterested.map((item, i) => {
        if (i !== index) return item;
        const next = { ...item, status: v };
        if (!PRICED_LINE_STATUSES.has(v)) {
          next.strength = '';
          next.unit_price = '';
          next.chance = DROPPED_LINE_STATUSES.has(v) ? '0' : '';
        } else if (v === 'Renewed') {
          next.chance = '100';
        } else {
          next.chance = chanceForStatus(v, next.chance === '0' ? '' : next.chance);
        }
        if (!DROPPED_LINE_STATUSES.has(v)) next.not_interested_reason = '';
        return next;
      }),
    }));
  };

  const handleUpdateFollowup = async () => {
    if (!selectedLead) return;
    setModalError(null);

    if (!updateForm.follow_up_date?.trim()) {
      setModalError('Next Follow-up Date is required');
      return;
    }
    if (updateForm.follow_up_date < todayDateString()) {
      setModalError('Follow-up date cannot be in the past');
      return;
    }
    if (!updateForm.remarks?.trim()) {
      setModalError('Remarks is required');
      return;
    }

    const selectedProducts = updateForm.productsInterested.filter(
      (p) => p.product_name && p.product_name.trim()
    );
    if (selectedProducts.length === 0) {
      setModalError('Add at least one product in Products Interested');
      return;
    }
    const illegalMove = selectedProducts.find((p) => {
      const next = normalizeProductLineStatus(p.status) || p.status;
      if (p.sale_type === 'renewal' || (p.sale_type === 'cross_sale' && !p.savedStatus)) return false;
      return !followUpStatusOptions(p.savedStatus).includes(next);
    });
    if (illegalMove) {
      const from = normalizeProductLineStatus(illegalMove.savedStatus) || illegalMove.savedStatus;
      setModalError(
        from === 'Hot'
          ? `"${illegalMove.product_name}" is Hot. It can only stay Hot or become Not Interested.`
          : `"${illegalMove.product_name}" is Warm. It can stay Warm, become Hot, or become Not Interested.`
      );
      return;
    }
    const incomplete = selectedProducts.find((p) => !isFollowUpProductLineComplete(p));
    if (incomplete) {
      if (incomplete.status === 'Not Interested') {
        setModalError(`Enter a reason why the school is not interested in "${incomplete.product_name}"`);
      } else if (incomplete.status === 'Not Renewed') {
        setModalError(`Enter a reason why "${incomplete.product_name}" was not renewed`);
      } else if ((Number(incomplete.unit_price) || 0) <= 0) {
        setModalError(`Enter Unit Price for "${incomplete.product_name}"`);
      } else if (
        (incomplete.status === 'Hot' || incomplete.status === 'Warm') &&
        ((Number(incomplete.strength) || 0) <= 0 || (Number(incomplete.chance) || 0) <= 0)
      ) {
        setModalError(
          `Enter Strength and Chance % for "${incomplete.product_name}" (required for Hot/Warm)`
        );
      } else if (incomplete.status === 'Hot' && Number(incomplete.chance) < 80) {
        setModalError(`Chance % for "${incomplete.product_name}" must be at least 80 when status is Hot`);
      } else if (incomplete.status === 'Warm' && Number(incomplete.chance) < 20) {
        setModalError(`Chance % for "${incomplete.product_name}" must be at least 20 when status is Warm`);
      } else {
        setModalError('Complete product details for each row');
      }
      return;
    }

    setUpdating(true);
    try {
      const validProducts = selectedProducts.map((p) => {
        const priced = PRICED_LINE_STATUSES.has(p.status);
        return {
          product_name: p.product_name.trim(),
          term: p.term || 'Term 1',
          status: normalizeLeadProductLineStatus(p.status) || p.status || 'Warm',
          strength: priced ? Number(p.strength) || 0 : 0,
          chance: p.status === 'Renewed' ? 100 : priced ? Number(p.chance) || 0 : 0,
          important: false,
          quantity: priced ? Number(p.strength) || 1 : 1,
          unit_price: priced ? Number(p.unit_price) || 0 : 0,
          not_interested_reason: DROPPED_LINE_STATUSES.has(p.status)
            ? String(p.not_interested_reason || '').trim()
            : '',
          // Keep class / series / level and Renewal vs Cross-Sale on the line.
          class: p.class,
          productCategory: p.productCategory,
          specs: p.specs,
          level: p.level,
          subject: p.subject,
          section: p.section,
          program: p.program,
          stream: p.stream,
          sale_type: p.sale_type,
        };
      });

      // The overall status follows the products; the server derives and stores the same value.
      // lead_status (school Hot/Warm/Cold mirror) is not echoed back so it cannot override them.
      const derivedPriority = deriveLeadPriorityFromDealProducts(validProducts);
      const payload: any = {
        follow_up_date: followUpDateToIso(updateForm.follow_up_date),
        remarks: updateForm.remarks,
      };
      payload.priority = derivedPriority || displayLeadDealPriority(selectedLead);
      payload.productsInterested = validProducts;

      // Use the endpoint that owns the record; a lead id falls back to dc-orders (legacy records).
      const updateDcOrder = selectedLead.sourceType === 'dc-order';
      try {
        await apiService.put(
          updateDcOrder ? `/dc-orders/${selectedLead._id}` : `/leads/${selectedLead._id}`,
          payload,
        );
      } catch (err) {
        if (updateDcOrder) throw err;
        await apiService.put(`/dc-orders/${selectedLead._id}`, payload);
      }

      setSuccessMessage('Follow-up created successfully!');
      closeUpdateModal();
      loadLeads();
    } catch (error: any) {
      setModalError(error.message || 'Failed to update lead');
    } finally {
      setUpdating(false);
    }
  };

  const openHistoryModal = async (lead: any) => {
    setOpenHistoryProducts(new Set());
    setHistoryLead(lead);
    setShowHistoryModal(true);
    setHistory([]);
    setHistoryLoading(true);
    try {
      let historyData: any[] = [];
      try {
        const apiHistory = await apiService.get(`/dc-orders/${lead._id}/history`);
        if (Array.isArray(apiHistory)) historyData = apiHistory;
      } catch {
        /* leads API has no history */
      }
      try {
        const full = await apiService.get(`/dc-orders/${lead._id}`);
        if (full?.updateHistory && Array.isArray(full.updateHistory)) {
          const existing = new Set(historyData.map((h) => new Date(h.updatedAt).getTime()));
          full.updateHistory.forEach((entry: any) => {
            const t = new Date(entry.updatedAt).getTime();
            if (!existing.has(t)) {
              historyData.push(entry);
              existing.add(t);
            }
          });
        }
        if (full) setHistoryLead({ ...lead, ...full });
      } catch {
        /* ignore */
      }
      if (historyData.length === 0 && lead.createdAt) {
        historyData.push({
          follow_up_date: lead.follow_up_date || null,
          remarks: lead.remarks || 'Lead created',
          priority: displayLeadDealPriority(lead),
          productsInterested: leadProductsToInterestedRows(lead),
          updatedAt: lead.createdAt,
          updatedBy: { name: 'System' },
        });
      }
      historyData.sort(
        (a, b) =>
          new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      );
      setHistory(historyData);
    } catch {
      if (lead.createdAt) {
        setHistory([
          {
            follow_up_date: lead.follow_up_date || null,
            remarks: lead.remarks || 'Lead created',
            priority: displayLeadDealPriority(lead),
            updatedAt: lead.createdAt,
          },
        ]);
      }
    } finally {
      setHistoryLoading(false);
    }
  };

  const formatDateTime = (dateString?: string) => {
    if (!dateString) return '—';
    try {
      return new Date(dateString).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return '—';
    }
  };

  const zoneItems = [
    { label: 'All Zones', value: 'all' },
    ...zones.map((z) => ({ label: z, value: z })),
  ];

  const productSelectItems = productNames.map((n) => ({ label: n, value: n }));

  return (
    <ScreenShell
      title="Follow-up Leads"
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={onRefresh}
    >
      {successMessage && (
        <MessageBanner type="success" message={successMessage} onDismiss={clearMessages} />
      )}
      {errorMessage && (
        <MessageBanner type="error" message={errorMessage} onDismiss={clearMessages} />
      )}

      <View style={styles.filtersCard}>
        {seesAllFollowups && (
          <WebSelect
            label="BDE"
            value={employeeFilter || 'all'}
            onValueChange={(v) => setEmployeeFilter(v === 'all' ? '' : v)}
            items={[
              { label: 'All BDEs', value: 'all' },
              ...bdeOptions.map((e) => ({ label: e.name, value: e._id })),
            ]}
            placeholder="All BDEs"
          />
        )}
        <View style={styles.searchRow}>
          <View style={{ flex: 1 }}>
            <WebInput
              style={styles.filterInput}
              placeholder="Search school, code, mobile, contact, town…"
              value={schoolFilter}
              onChangeText={setSchoolFilter}
            />
          </View>
          <TouchableOpacity style={styles.refreshBtn} onPress={loadLeads}>
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>
      </View>

      {leads.length === 0 ? (
        <EmptyState
          icon="📞"
          title="No Follow-up Leads"
          message={
            allLeads.length === 0
              ? 'Only open leads (not yet converted to clients) appear here.'
              : 'No leads match the current filters.'
          }
        />
      ) : (
        leads.map((lead) => {
          const isOverdue = isFollowUpDateOverdue(lead.follow_up_date);
          const productRows = groupInterestedRowsForDisplay(leadProductsToInterestedRows(lead));
          const productsOpen = expandedLeads.has(String(lead._id));
          const priority = displayLeadDealPriority(lead);
          const town = leadTown(lead);

          return (
            <Card key={lead._id} style={lead.isChain ? styles.cardChain : undefined}>
              <CardTitle
                title={lead.school_name || 'Unnamed School'}
                subtitle={[lead.school_code, town].filter(Boolean).join(' · ') || undefined}
                badge={priority}
                tone={priorityTone(priority)}
              />
              {seesAllFollowups && (lead.assignedToName || lead.assignedToId) ? (
                <InfoRow
                  label="BDE"
                  value={
                    lead.assignedToName ||
                    bdeOptions.find((e) => e._id === lead.assignedToId)?.name ||
                    'Assigned'
                  }
                />
              ) : null}
              <InfoRow label="Location" value={lead.location || undefined} />
              <InfoRow label="Contact" value={lead.contact_person || undefined} />
              <InfoRow label="Mobile" value={lead.contact_mobile || undefined} phone />
              <InfoRow
                label="Follow-up"
                value={
                  <Text style={[styles.dateValue, isOverdue && styles.dateValueOverdue]}>
                    {formatDateOnly(lead.follow_up_date)}
                    {isOverdue ? '  (overdue)' : ''}
                  </Text>
                }
              />
              <InfoRow
                label={`Products (${productRows.length})`}
                value={
                  productRows.length === 0 ? (
                    <Text style={styles.productsEmpty}>—</Text>
                  ) : (
                    <View style={styles.productsHeader}>
                      <Text style={[styles.productsEmpty, { flex: 1 }]} numberOfLines={2}>
                        {productsOpen ? '' : productRows.map((p) => p.product_name).join(', ')}
                      </Text>
                      <TouchableOpacity accessibilityRole="button" onPress={() => toggleProducts(String(lead._id))}>
                        <Text style={styles.productsToggle}>{productsOpen ? 'Hide' : 'Show'}</Text>
                      </TouchableOpacity>
                    </View>
                  )
                }
              />
              {productsOpen && productRows.length > 0 ? (
                <ProductStatusTable
                  rows={productRows.map((p) => ({
                    name: p.product_name,
                    chance: p.chance,
                    status: p.status,
                    detail: [
                      p.strength > 0 ? `Str ${p.strength}` : null,
                      p.classes.length > 1 ? `Classes ${p.classes.join(', ')}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  }))}
                />
              ) : null}
              {lead.remarks ? (
                <InfoRow
                  label="Remarks"
                  value={
                    <Text style={styles.remarksText} numberOfLines={3}>
                      {lead.remarks}
                    </Text>
                  }
                />
              ) : null}

              <View style={{ marginTop: 8 }}>
                <SchoolVisitActions
                  day={fieldDay.day}
                  reload={fieldDay.reload}
                  school={{ schoolName: lead.school_name || 'School', schoolCode: lead.school_code || undefined, leadId: lead._id }}
                  forFollowUpLead
                />
              </View>

              {(() => {
                const open = fieldDay.day?.openVisit;
                const visitSchool: VisitSchool = { schoolName: lead.school_name || 'School', schoolCode: lead.school_code || undefined, leadId: lead._id };
                const here = !!open && !!sameSchool(open, visitSchool);
                const needCheckIn = () => explainCheckInLock(visitSchool);
                return (
              <ActionRow>
                <TouchableOpacity
                  style={[styles.actionButton, styles.updateButton, !here && styles.lockedButton]}
                  onPress={() => (here ? openUpdateModal(lead) : needCheckIn())}
                >
                  <Text style={styles.actionButtonText}>{here ? 'Create Follow-up' : '🔒 Create Follow-up'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionButton, styles.outlineButton, !here && styles.lockedButton]}
                  onPress={() => (here ? navigation.navigate('LeadEdit', { id: lead._id }) : needCheckIn())}
                >
                  <Text style={styles.outlineButtonText}>{here ? 'Edit Lead' : '🔒 Edit Lead'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionButton, styles.outlineButton]}
                  onPress={() => openHistoryModal(lead)}
                >
                  <Text style={styles.outlineButtonText}>View History</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionButton, styles.closeButton]}
                  accessibilityRole="button"
                  onPress={() => {
                    const id = lead?._id ? String(lead._id) : '';
                    if (!id) {
                      setErrorMessage('This lead has no id, so it cannot be closed.');
                      return;
                    }
                    if (!navigateRoot('LeadClose', { id })) {
                      navigation.navigate('LeadClose', { id });
                    }
                  }}
                >
                  <Text style={styles.actionButtonText}>Close Lead</Text>
                </TouchableOpacity>
              </ActionRow>
                );
              })()}
            </Card>
          );
        })
      )}

      <FieldApprovalRequestModal
        visible={!!approvalSchool}
        onClose={() => setApprovalSchool(null)}
        onSent={fieldDay.reload}
        schoolName={approvalSchool?.schoolName}
      />

      {/* Create Follow-up Modal */}
      <Modal visible={showUpdateModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: sheetBottom }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Follow-up</Text>
              <TouchableOpacity onPress={closeUpdateModal}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody}>
              {modalError && (
                <MessageBanner type="error" message={modalError} onDismiss={() => setModalError(null)} />
              )}
              {selectedLead && (
                <>
                  <Text style={styles.modalSchool}>{selectedLead.school_name || 'Unknown'}</Text>

                  <Text style={styles.modalLabel}>Next Follow-up Date *</Text>
                  {Platform.OS === 'web' ? (
                    React.createElement('input', {
                      type: 'date',
                      value: updateForm.follow_up_date || '',
                      min: todayDateString(),
                      onChange: (e: any) =>
                        setUpdateForm((f) => ({
                          ...f,
                          follow_up_date: e.target.value || '',
                        })),
                      style: {
                        width: '100%',
                        padding: 14,
                        borderRadius: 12,
                        border: '1px solid #E2E8F0',
                        fontSize: 16,
                        backgroundColor: '#fff',
                        color: '#1E293B',
                        boxSizing: 'border-box',
                        marginBottom: 12,
                      },
                    })
                  ) : (
                    <>
                      <TouchableOpacity
                        style={styles.dateTouchable}
                        onPress={() => setShowFollowUpDatePicker(true)}
                      >
                        <Text
                          style={[
                            styles.dateText,
                            !updateForm.follow_up_date && styles.datePlaceholder,
                          ]}
                        >
                          {ymdToDmy(updateForm.follow_up_date) || 'Tap to pick date'}
                        </Text>
                        <Text>📅</Text>
                      </TouchableOpacity>

                      {showFollowUpDatePicker && Platform.OS === 'android' ? (
                        <DateTimePicker
                          value={
                            updateForm.follow_up_date
                              ? new Date(updateForm.follow_up_date + 'T12:00:00')
                              : new Date()
                          }
                          mode="date"
                          minimumDate={new Date()}
                          display="default"
                          onChange={(event, d) => {
                            setShowFollowUpDatePicker(false);
                            if (event.type === 'set' && d) {
                              const y = d.getFullYear();
                              const m = String(d.getMonth() + 1).padStart(2, '0');
                              const day = String(d.getDate()).padStart(2, '0');
                              setUpdateForm((f) => ({
                                ...f,
                                follow_up_date: `${y}-${m}-${day}`,
                              }));
                            }
                          }}
                        />
                      ) : null}

                      {showFollowUpDatePicker && Platform.OS === 'ios' ? (
                        <Modal visible transparent animationType="slide">
                          <TouchableOpacity
                            style={styles.dateOverlay}
                            activeOpacity={1}
                            onPress={() => setShowFollowUpDatePicker(false)}
                          />
                          <View style={styles.datePickerBox}>
                            <View style={styles.datePickerHeader}>
                              <Text style={styles.datePickerTitle}>Follow-up date</Text>
                              <TouchableOpacity onPress={() => setShowFollowUpDatePicker(false)}>
                                <Text style={styles.doneText}>Done</Text>
                              </TouchableOpacity>
                            </View>
                            <DateTimePicker
                              value={
                                updateForm.follow_up_date
                                  ? new Date(updateForm.follow_up_date + 'T12:00:00')
                                  : new Date()
                              }
                              mode="date"
                              minimumDate={new Date()}
                              display="spinner"
                              onChange={(_, d) => {
                                if (d) {
                                  const y = d.getFullYear();
                                  const m = String(d.getMonth() + 1).padStart(2, '0');
                                  const day = String(d.getDate()).padStart(2, '0');
                                  setUpdateForm((f) => ({
                                    ...f,
                                    follow_up_date: `${y}-${m}-${day}`,
                                  }));
                                }
                              }}
                            />
                          </View>
                        </Modal>
                      ) : null}
                    </>
                  )}

                  <View style={styles.productsSectionHeader}>
                    <Text style={styles.modalLabel}>Products Interested *</Text>
                  </View>

                  {updateForm.productsInterested.length === 0 ? (
                    <Text style={styles.hint}>No products added yet.</Text>
                  ) : (
                    updateForm.productsInterested.map((product, index) => {
                      const priced = PRICED_LINE_STATUSES.has(product.status);
                      const isNewCrossSale = product.sale_type === 'cross_sale' && !product.savedStatus;
                      const statusOptions = followUpStatusOptions(
                        product.savedStatus || product.status,
                        product.sale_type || (isNewCrossSale ? 'cross_sale' : undefined),
                      );
                      const detail = lineDetailLabel(product);
                      return (
                        <View key={`pi-${index}`} style={styles.productRowCard}>
                          <WebSelect
                            label="Product"
                            value={product.product_name}
                            disabled={!isNewCrossSale}
                            onValueChange={(v) =>
                              updateInterestedProduct(index, 'product_name', v)
                            }
                            items={
                              product.product_name &&
                              !productNames.includes(product.product_name)
                                ? [
                                    ...productSelectItems,
                                    { label: product.product_name, value: product.product_name },
                                  ]
                                : productSelectItems
                            }
                            placeholder="Select product"
                          />
                          {product.sale_type ? (
                            <View style={styles.saleTypeRow}>
                              <Text
                                style={[
                                  styles.saleTypeBadge,
                                  product.sale_type === 'renewal'
                                    ? styles.saleTypeRenewal
                                    : styles.saleTypeCrossSale,
                                ]}
                              >
                                {product.sale_type === 'renewal' ? 'Previous product' : 'Other product'}
                              </Text>
                              {detail ? (
                                <Text style={styles.lineDetailText} numberOfLines={2}>
                                  {detail}
                                </Text>
                              ) : null}
                            </View>
                          ) : null}
                          <WebSelect
                            label="Status"
                            value={product.status}
                            onValueChange={(v) => changeInterestedStatus(index, v)}
                            items={statusOptions.map((st) => ({
                              label: STATUS_LABELS[st] || st,
                              value: st,
                            }))}
                          />
                          <View style={styles.numbersRow}>
                            <View style={styles.numberCell}>
                              <Text style={styles.numberLabel}>Strength</Text>
                              <WebInput
                                style={[styles.input, !priced && styles.inputDisabled]}
                                placeholder="Qty"
                                value={product.strength}
                                editable={priced}
                                onChangeText={(t) => updateInterestedProduct(index, 'strength', t)}
                                keyboardType="number-pad"
                              />
                            </View>
                            <View style={styles.numberCell}>
                              <Text style={styles.numberLabel}>Unit Price</Text>
                              <WebInput
                                style={[styles.input, !priced && styles.inputDisabled]}
                                placeholder="₹"
                                value={product.unit_price}
                                editable={priced}
                                onChangeText={(t) => updateInterestedProduct(index, 'unit_price', t)}
                                keyboardType="decimal-pad"
                              />
                            </View>
                            <View style={styles.numberCell}>
                              <Text style={styles.numberLabel}>Chance %</Text>
                              <WebInput
                                style={[styles.input, !priced && styles.inputDisabled]}
                                placeholder="%"
                                value={product.chance}
                                editable={priced}
                                onChangeText={(t) => updateInterestedProduct(index, 'chance', t)}
                                keyboardType="number-pad"
                              />
                            </View>
                          </View>
                          {DROPPED_LINE_STATUSES.has(product.status) ? (
                            <WebInput
                              style={styles.input}
                              placeholder={
                                product.status === 'Not Renewed'
                                  ? 'Reason not renewed *'
                                  : 'Reason not interested *'
                              }
                              value={product.not_interested_reason}
                              onChangeText={(t) =>
                                updateInterestedProduct(index, 'not_interested_reason', t)
                              }
                            />
                          ) : null}
                        </View>
                      );
                    })
                  )}
                  {selectedLead?.lead_type === 'renewal' ? (
                    <TouchableOpacity onPress={addCrossSaleProduct} style={styles.addCrossSaleBtn}>
                      <Text style={styles.addProductLink}>+ Add cross-sale product</Text>
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.hint}>
                    {selectedLead?.lead_type === 'renewal'
                      ? "Mark each of last year's products Renewed (continues) or Not Renewed (stopped, with a reason). New products added here are Cross-Sale and follow the same rules as a new school."
                      : 'Products are locked. Hot can only stay Hot or become Not Interested. Warm can stay Warm, become Hot, or become Not Interested. Yet to Visit can change to any status.'}
                  </Text>

                  <Text style={styles.modalLabel}>Remarks *</Text>
                  <WebInput
                    style={[styles.input, styles.textArea]}
                    placeholder="Enter remarks for this follow-up"
                    value={updateForm.remarks}
                    onChangeText={(text) => setUpdateForm({ ...updateForm, remarks: text })}
                    multiline
                    numberOfLines={4}
                  />
                </>
              )}
            </ScrollView>
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonCancel]}
                onPress={closeUpdateModal}
              >
                <Text style={styles.modalButtonTextCancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.modalButtonSubmit]}
                onPress={handleUpdateFollowup}
                disabled={updating}
              >
                {updating ? (
                  <ActivityIndicator color={colors.textLight} />
                ) : (
                  <Text style={styles.modalButtonTextSubmit}>Create Follow-up</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* History Modal */}
      <Modal visible={showHistoryModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { paddingBottom: sheetBottom }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Follow-up History</Text>
              <TouchableOpacity onPress={() => setShowHistoryModal(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody}>
              {historyLead && (
                <Text style={styles.modalSchool}>{historyLead.school_name}</Text>
              )}
              {historyLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
              ) : history.length === 0 ? (
                <Text style={styles.hint}>No history entries yet.</Text>
              ) : (
                history.map((item, idx) => (
                  <View key={idx} style={styles.historyCard}>
                    <Text style={styles.historyDate}>{formatDateTime(item.updatedAt)}</Text>
                    <Text style={styles.historyMeta}>
                      Status:{' '}
                      {(Array.isArray(item.productsInterested) &&
                        deriveLeadPriorityFromDealProducts(item.productsInterested)) ||
                        item.priority ||
                        displayLeadDealPriority(historyLead || {})}
                    </Text>
                    {item.follow_up_date ? (
                      <Text style={styles.historyMeta}>
                        Next follow-up: {formatDateOnly(item.follow_up_date)}
                      </Text>
                    ) : null}
                    {item.remarks ? (
                      <Text style={styles.historyRemarks}>{item.remarks}</Text>
                    ) : null}
                    {Array.isArray(item.productsInterested) &&
                    item.productsInterested.length > 0 ? (
                      <View style={{ marginTop: 6 }}>
                        <View style={styles.productsHeader}>
                          <Text style={styles.historyProducts}>
                            Products ({item.productsInterested.filter((p: any) => p?.product_name).length})
                          </Text>
                          <TouchableOpacity
                            accessibilityRole="button"
                            onPress={() =>
                              setOpenHistoryProducts((prev) => {
                                const next = new Set(prev);
                                if (next.has(idx)) next.delete(idx);
                                else next.add(idx);
                                return next;
                              })
                            }
                          >
                            <Text style={styles.productsToggle}>
                              {openHistoryProducts.has(idx) ? 'Hide ▲' : 'Show ▼'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                        {openHistoryProducts.has(idx) ? (
                          <ProductStatusTable
                            rows={item.productsInterested
                              .filter((p: any) => p?.product_name)
                              .map((p: any) => ({
                                name: p.product_name,
                                chance: p.chance ?? p.renewal_pct,
                                status: p.status,
                                detail: p.term || '',
                              }))}
                          />
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1 },
  contentContainer: { padding: 16, paddingBottom: 32 },
  filtersCard: { marginBottom: 4 },
  searchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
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
  filterLabel: {
    ...typography.body.small,
    color: colors.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  filterInput: { marginBottom: 12 },
  emptyContainer: { alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { ...typography.heading.h2, color: colors.textPrimary, marginBottom: 8 },
  emptySubtitle: {
    ...typography.body.medium,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  card: {
    backgroundColor: colors.backgroundLight,
    borderRadius: 16,
    marginBottom: 16,
    shadowColor: colors.shadowDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
    overflow: 'hidden',
  },
  cardTop: { padding: 16, paddingBottom: 12 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  schoolInfo: { flex: 1, marginRight: 12 },
  schoolName: { ...typography.heading.h3, color: colors.textPrimary, marginBottom: 4 },
  locationRow: { flexDirection: 'row', alignItems: 'center' },
  locationIcon: { fontSize: 14, marginRight: 4 },
  locationText: { ...typography.body.small, color: colors.textSecondary },
  priorityBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1 },
  priorityText: { ...typography.body.small, fontWeight: '600', fontSize: 11 },
  divider: { height: 1, backgroundColor: colors.border, marginHorizontal: 16 },
  cardBody: { padding: 16, paddingTop: 12 },
  infoGrid: { flexDirection: 'row', marginBottom: 12 },
  infoItem: { flex: 1, marginRight: 8 },
  infoLabel: { ...typography.body.small, color: colors.textSecondary, marginBottom: 2 },
  infoValue: { ...typography.body.medium, color: colors.textPrimary, fontWeight: '500' },
  dateContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    padding: 10,
    backgroundColor: colors.info + '08',
    borderRadius: 8,
    marginBottom: 10,
  },
  dateContainerOverdue: { backgroundColor: colors.error + '08' },
  dateLabel: { ...typography.body.small, color: colors.textSecondary },
  dateValue: { fontSize: 14, color: colors.textPrimary, fontWeight: '500' },
  dateValueOverdue: { color: colors.error, fontWeight: '600' },
  productsBlock: { marginBottom: 10 },
  productsLabel: {
    ...typography.body.small,
    color: colors.textSecondary,
    marginBottom: 6,
    fontWeight: '600',
  },
  productsEmpty: { fontSize: 14, color: colors.textPrimary },
  productsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  pTable: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: 'hidden', marginTop: 4, marginBottom: 4 },
  pRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.backgroundLight,
  },
  pRowLast: { borderBottomWidth: 0 },
  pHead: { backgroundColor: colors.background },
  pHeadText: { ...typography.body.small, color: colors.textSecondary, fontWeight: '700' },
  pCellName: { flex: 2, paddingRight: 6 },
  pCellPct: { flex: 1, textAlign: 'center', ...typography.body.small, color: colors.textPrimary },
  pCellStatus: { flex: 1.3, textAlign: 'right', ...typography.body.small },
  pName: { ...typography.body.medium, color: colors.textPrimary, fontWeight: '600' },
  pDetail: { ...typography.body.small, color: colors.textSecondary, marginTop: 2 },
  pStatus: { color: colors.textPrimary, fontWeight: '600' },
  productsToggle: { ...typography.body.small, color: colors.primary, fontWeight: '700', paddingHorizontal: 4 },
  closeLeadTop: {
    backgroundColor: colors.success,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  productLine: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 6,
    backgroundColor: colors.backgroundLight,
  },
  productLineName: {
    ...typography.body.medium,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  productLineMeta: {
    ...typography.body.small,
    color: colors.textSecondary,
    marginTop: 2,
  },
  remarksContainer: { marginTop: 4 },
  remarksLabel: { ...typography.body.small, color: colors.textSecondary, marginBottom: 4 },
  remarksText: { fontSize: 14, color: colors.textPrimary },
  cardFooter: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionButton: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    minWidth: '47%',
    flexGrow: 1,
    alignItems: 'center',
  },
  updateButton: { backgroundColor: colors.primaryDark },
  outlineButton: { backgroundColor: colors.backgroundLight, borderWidth: 1, borderColor: colors.border },
  lockedButton: { opacity: 0.45 },
  outlineButtonText: { fontSize: 14, color: colors.textPrimary, fontWeight: '600' },
  closeButton: { backgroundColor: colors.success },
  actionButtonText: { fontSize: 14, color: colors.textLight, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: {
    backgroundColor: colors.backgroundLight,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  modalClose: { fontSize: 24, color: colors.textSecondary },
  modalBody: { padding: 16, maxHeight: 480 },
  modalSchool: { fontSize: 15, fontWeight: '600', color: colors.textPrimary, marginBottom: 12 },
  modalLabel: { fontSize: 13, color: colors.textSecondary, marginBottom: 6, fontWeight: '600' },
  input: { marginBottom: 12 },
  textArea: { minHeight: 90, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.textTertiary, marginBottom: 12, lineHeight: 18 },
  dateTouchable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundLight,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#DCE3EC',
    marginBottom: 14,
  },
  dateText: { fontSize: 15, color: colors.textPrimary },
  datePlaceholder: { color: colors.textSecondary },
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
  datePickerTitle: { ...typography.heading.h3, color: colors.textPrimary },
  doneText: { color: colors.primary, fontWeight: '600' },
  cardChain: { borderColor: '#93C5FD', backgroundColor: colors.accent },
  schoolTagRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  schoolTownBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F5F5F5',
    color: '#404040',
    fontSize: 12,
    fontWeight: '500',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
    overflow: 'hidden',
  },
  schoolCodeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EFF6FF',
    color: '#1D4ED8',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
    overflow: 'hidden',
  },
  saleTypeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: -4, marginBottom: 8 },
  saleTypeBadge: { fontSize: 11, fontWeight: '600', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  saleTypeRenewal: { backgroundColor: '#D1FAE5', color: '#065F46' },
  saleTypeCrossSale: { backgroundColor: '#DBEAFE', color: '#1E40AF' },
  lineDetailText: { fontSize: 11, color: colors.textSecondary, flexShrink: 1 },
  numbersRow: { flexDirection: 'row', gap: 8 },
  numberCell: { flex: 1 },
  numberLabel: { fontSize: 12, color: colors.textSecondary, marginBottom: 4 },
  inputDisabled: { backgroundColor: colors.backgroundMuted, color: colors.textMuted },
  addCrossSaleBtn: { paddingVertical: 8 },
  productsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  addProductLink: { color: colors.primary, fontWeight: '600' },
  productRowCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    backgroundColor: colors.background,
  },
  importantToggle: { marginBottom: 8 },
  starOn: { color: '#eab308', fontWeight: '600' },
  starOff: { color: colors.textSecondary },
  removeLink: { color: colors.error, fontSize: 13 },
  modalFooter: {
    flexDirection: 'row',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 12,
  },
  modalButton: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  modalButtonCancel: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalButtonSubmit: { backgroundColor: colors.primaryDark },
  modalButtonTextCancel: { fontSize: 15, color: colors.textPrimary, fontWeight: '600' },
  modalButtonTextSubmit: { fontSize: 15, color: colors.textLight, fontWeight: '700' },
  historyCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    backgroundColor: colors.background,
  },
  historyDate: { ...typography.body.medium, fontWeight: '600', color: colors.textPrimary },
  historyMeta: { ...typography.body.small, color: colors.textSecondary, marginTop: 4 },
  historyRemarks: { ...typography.body.medium, color: colors.textPrimary, marginTop: 8 },
  historyProducts: { ...typography.body.small, color: colors.textSecondary, marginTop: 6 },
});
