/**
 * V1.2 §9 stock-return statuses — labels are identical on web and app
 * (mirror: web lib/returnStatus.ts; server: backend/utils/returnReconcile.js).
 * Flow: Draft → Submitted (BDE, with LR) → Received (warehouse physical count) → Completed (Admin damaged qty).
 * Sent Back = returned to the BDE to correct LR / entries.
 */
export const RETURN_STATUS_LABELS: Record<string, string> = {
  Draft: 'Draft',
  Submitted: 'Awaiting Warehouse Receipt',
  'Sent Back': 'Sent Back to BDE',
  Received: 'Received - Awaiting Admin Review',
  Reconciling: 'Reconciling',
  Completed: 'Completed',
  Rejected: 'Rejected',
  'Pending Manager Approval': 'Received - Awaiting Admin Review',
  WAREHOUSE_MANAGER_PENDING: 'Received - Awaiting Admin Review',
  Approved: 'Completed',
  'Partially Approved': 'Completed',
  'Stock Updated': 'Completed',
  Closed: 'Completed',
};

export const RETURN_STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'Draft', label: 'Draft' },
  { value: 'Submitted', label: 'Awaiting Warehouse Receipt' },
  { value: 'Sent Back', label: 'Sent Back to BDE' },
  { value: 'Received', label: 'Received - Awaiting Admin Review' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Rejected', label: 'Rejected' },
];

export const CREDITED_RETURN_STATUSES = ['Completed', 'Approved', 'Partially Approved', 'Stock Updated', 'Closed'];

export function returnStatusLabel(status?: string | null): string {
  const s = String(status || '');
  return RETURN_STATUS_LABELS[s] || s;
}

export function returnStatusColor(status?: string | null): string {
  switch (returnStatusLabel(status)) {
    case 'Awaiting Warehouse Receipt':
      return '#2563EB';
    case 'Sent Back to BDE':
      return '#EA580C';
    case 'Received - Awaiting Admin Review':
    case 'Reconciling':
      return '#CA8A04';
    case 'Completed':
      return '#16A34A';
    case 'Rejected':
      return '#DC2626';
    default:
      return '#6B7280';
  }
}
