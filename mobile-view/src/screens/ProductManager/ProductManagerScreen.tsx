import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { apiService } from '../../services/api';
import { colors } from '../../theme/colors';
import ScreenShell from '../../ui/ScreenShell';
import { Card, CardTitle, InfoRow, toneFor } from '../../ui/Kit';
import { useAuth } from '../../context/AuthContext';
import PendingAdvanceApprovalsCard from '../../components/PendingAdvanceApprovalsCard';
import { openFeedbackFile, type FeedbackRef } from '../../lib/feedbackFile';

/**
 * V1.2 §11: DC-completed schools for the assigned products with books sent, payments, trainers,
 * trainer schedule and feedback forms. The server sends no BDE details to a Product Manager.
 */
type Dashboard = {
  manager: { name: string };
  products: Array<{ name: string }>;
  schools: Array<{
    schoolName: string;
    schoolCode: string;
    zone: string;
    cluster: string;
    zonalManager: string;
    city: string;
    address: string;
    contactPerson: string;
    contactMobile: string;
    remarks: string;
    products: Array<{ name: string; relationship: string }>;
    totalBooksSent: number;
    deliveryDate: string | null;
    payment: { approvedAmount: number; pendingAmount: number; count: number; lastPaymentDate: string | null };
    trainers: string[];
    feedbackForms: Array<FeedbackRef & { day: string; trainerName: string }>;
    lastTrainingDay: string | null;
    deliveryStatus?: string;
  }>;
  deliveries: Array<{ id: string; schoolName: string; products: string[]; dcStatus: string; deliveryDate: string | null; quantity: number }>;
  schedule: Array<{
    id: string;
    day: string;
    schoolName: string;
    trainerName: string;
    activityType: string;
    product: string;
    durationMinutes: number | null;
    feedbackAt: string | null;
    status: string;
    feedback: FeedbackRef | null;
  }>;
  trainers: Array<{ _id: string; name: string; completionRate: number; completed: number; incomplete?: number; schools: number; feedbackOnFile: number }>;
};

const money = (n: number) => `\u20B9${Number(n || 0).toLocaleString('en-IN')}`;
const day = (v?: string | null) => (v ? new Date(v).toLocaleDateString('en-GB') : '\u2014');
const openPdf = (ref: FeedbackRef) => openFeedbackFile(ref, { productManager: true });

export default function ProductManagerScreen({ embedded, managerId, header }: { embedded?: boolean; managerId?: string; navigation?: any; header?: React.ReactNode }) {
  const [showSchools, setShowSchools] = useState(!embedded);
  const { user } = useAuth();
  const id = managerId || user?._id;
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    apiService
      .get(`/product-manager/${id}/dashboard`)
      .then((payload) => {
        if (!cancelled) setData(payload);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'Failed to load assigned products');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const body = loading || error || !data ? (
    <ScrollView contentContainerStyle={styles.content}>
      {header}
      {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} /> : error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  ) : (
    <ScrollView contentContainerStyle={styles.content}>
      {header}
      <PendingAdvanceApprovalsCard />
      <Card>
        <CardTitle title={data.manager?.name || 'Product Manager'} subtitle="Product Manager" />
        <Text style={styles.meta}>
          {(data.products || []).map((item) => item.name).join(', ') || 'No products assigned yet'}
        </Text>
      </Card>
      <TouchableOpacity style={styles.foldRow} onPress={() => setShowSchools((v) => !v)} activeOpacity={0.7}>
        <Text style={styles.foldTitle}>Schools ({data.schools?.length || 0})</Text>
        <Text style={styles.foldLink}>{showSchools ? 'Hide ▲' : 'Show ▼'}</Text>
      </TouchableOpacity>
      {(showSchools ? data.schools || [] : []).map((school) => (
        <Card key={`${school.schoolCode}-${school.schoolName}`}>
          <CardTitle
            title={school.schoolName}
            subtitle={school.schoolCode || undefined}
            badge={school.deliveryStatus || undefined}
            tone={toneFor(school.deliveryStatus)}
          />
          <InfoRow label="Zone" value={school.zone || '\u2014'} />
          <InfoRow label="Cluster" value={school.cluster || '\u2014'} />
          <InfoRow label="Zonal Manager" value={school.zonalManager || '\u2014'} />
          <InfoRow label="Contact" value={school.contactPerson || undefined} />
          <InfoRow label="Mobile" value={school.contactMobile || undefined} phone />
          <InfoRow label="Address" value={[school.address, school.city].filter(Boolean).join(', ') || undefined} />
          <InfoRow label="Products" value={(school.products || []).map((item) => `${item.name} (${item.relationship})`).join(', ')} />
          <InfoRow label="Books sent" value={`${school.totalBooksSent || 0}${school.deliveryDate ? ` (${day(school.deliveryDate)})` : ''}`} />
          <InfoRow label="Payments received" value={money(school.payment?.approvedAmount || 0)} />
          {school.payment?.pendingAmount ? <InfoRow label="Payments pending" value={money(school.payment.pendingAmount)} /> : null}
          <InfoRow label="Trainers" value={(school.trainers || []).join(', ') || undefined} />
          <InfoRow label="Remarks" value={school.remarks || undefined} />
          {(school.feedbackForms || []).slice(0, 6).map((form) => (
            <TouchableOpacity key={`${form.kind}-${form.id}`} onPress={() => openPdf(form)}>
              <Text style={styles.link}>Feedback form {form.day} \u00B7 {form.trainerName}</Text>
            </TouchableOpacity>
          ))}
        </Card>
      ))}
      <Text style={styles.section}>Books Sent ({data.deliveries?.length || 0})</Text>
      {(data.deliveries || []).slice(0, 40).map((row) => (
        <Card key={row.id}>
          <CardTitle title={row.schoolName} badge={row.dcStatus || undefined} tone={toneFor(row.dcStatus)} />
          <InfoRow label="Products" value={(row.products || []).join(', ')} />
          <InfoRow label="Books" value={String(row.quantity || 0)} />
          <InfoRow label="Delivered" value={day(row.deliveryDate)} />
        </Card>
      ))}
      <Text style={styles.section}>Trainer Schedule ({data.schedule?.length || 0})</Text>
      {(data.schedule || []).slice(0, 40).map((row) => {
        const label = row.status === 'Completed' ? 'Training Completed' : row.status;
        return (
          <Card key={row.id}>
            <CardTitle title={row.schoolName} subtitle={`${row.day} \u00B7 ${row.trainerName}`} badge={label} tone={toneFor(label)} />
            <InfoRow label="Activity" value={[row.activityType, row.product].filter(Boolean).join(' \u00B7 ') || undefined} />
            {row.durationMinutes != null && row.feedbackAt ? <InfoRow label="Duration" value={`${row.durationMinutes} min`} /> : null}
            {row.feedback ? (
              <TouchableOpacity onPress={() => openPdf(row.feedback as FeedbackRef)}>
                <Text style={styles.link}>View feedback form</Text>
              </TouchableOpacity>
            ) : null}
          </Card>
        );
      })}
      <Text style={styles.section}>Trainers</Text>
      {(data.trainers || []).map((trainer) => (
        <Card key={trainer._id}>
          <CardTitle title={trainer.name} badge={`${trainer.completionRate}%`} tone="info" />
          <InfoRow label="Schools" value={String(trainer.schools || 0)} />
          <InfoRow label="Completed" value={String(trainer.completed)} />
          <InfoRow label="Incomplete" value={String(trainer.incomplete || 0)} />
          <InfoRow label="Feedback forms" value={String(trainer.feedbackOnFile)} />
        </Card>
      ))}
    </ScrollView>
  );

  if (embedded) return <View style={{ flex: 1 }}>{body}</View>;
  return <ScreenShell title="My Products">{body}</ScreenShell>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 40 },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  section: {
    marginTop: 8,
    marginBottom: 8,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textTertiary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  foldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundLight,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EEF2F7',
    paddingHorizontal: 16,
    minHeight: 48,
    marginBottom: 12,
  },
  foldTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  foldLink: { fontSize: 14, fontWeight: '600', color: colors.primaryDark },
  meta: { color: colors.textTertiary, fontSize: 13, lineHeight: 18 },
  error: { color: colors.error, padding: 16, fontSize: 14 },
  link: { color: colors.primaryDark, fontSize: 13, fontWeight: '600', paddingVertical: 4 },
});
