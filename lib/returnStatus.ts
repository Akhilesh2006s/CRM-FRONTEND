/**
 * V1.2 §9 stock-return statuses — labels are identical on web and app
 * (mirror: mobile-view/src/utils/returnStatus.ts; server: backend/utils/returnReconcile.js).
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
  // legacy statuses (before the V1.2 migration)
  'Pending Manager Approval': 'Received - Awaiting Admin Review',
  WAREHOUSE_MANAGER_PENDING: 'Received - Awaiting Admin Review',
  Approved: 'Completed',
  'Partially Approved': 'Completed',
  'Stock Updated': 'Completed',
  Closed: 'Completed',
}

/** Status filter options (value = server status; the server also matches legacy equivalents). */
export const RETURN_STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'Draft', label: 'Draft' },
  { value: 'Submitted', label: 'Awaiting Warehouse Receipt' },
  { value: 'Sent Back', label: 'Sent Back to BDE' },
  { value: 'Received', label: 'Received - Awaiting Admin Review' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Rejected', label: 'Rejected' },
]

/** Statuses whose BDE return quantity is credited to the school (billable = sent − BDE return qty). */
export const CREDITED_RETURN_STATUSES = ['Completed', 'Approved', 'Partially Approved', 'Stock Updated', 'Closed']

export function returnStatusLabel(status?: string | null): string {
  const s = String(status || '')
  return RETURN_STATUS_LABELS[s] || s
}

export function returnStatusTone(status?: string | null): string {
  switch (returnStatusLabel(status)) {
    case 'Draft':
      return 'bg-gray-100 text-gray-800'
    case 'Awaiting Warehouse Receipt':
      return 'bg-blue-100 text-blue-800'
    case 'Sent Back to BDE':
      return 'bg-orange-100 text-orange-800'
    case 'Received - Awaiting Admin Review':
    case 'Reconciling':
      return 'bg-yellow-100 text-yellow-800'
    case 'Completed':
      return 'bg-green-100 text-green-800'
    case 'Rejected':
      return 'bg-red-100 text-red-800'
    default:
      return 'bg-gray-100 text-gray-800'
  }
}
