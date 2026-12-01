/**
 * Expense cycle + approval window (spec 13) and road-distance state (spec 3.4), from the fields the
 * API adds to every expense. Same labels as the web (components/expenses/ExpenseCycleInfo.tsx).
 */
export type ExpenseCycleFields = {
  cycleKey?: string;
  cycleLabel?: string;
  approvalWindowStart?: string | null;
  approvalWindowEnd?: string | null;
  approvalWindowState?: 'before' | 'open' | 'closed' | null;
  roadDistanceStatus?: 'ok' | 'pending' | 'none';
  roadDistancePendingSegments?: number;
  trackedDistanceKm?: number;
};

const shortDay = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' }) : '';

/** "Cycle 1 - Nov 2026 · Approve 15 Nov – 20 Nov", plus "Approval window closed" when past. */
export function expenseCycleText(e: ExpenseCycleFields): string {
  if (!e.cycleKey) return '-';
  const window = e.approvalWindowStart && e.approvalWindowEnd ? ` · Approve ${shortDay(e.approvalWindowStart)} – ${shortDay(e.approvalWindowEnd)}` : '';
  const closed = e.approvalWindowState === 'closed' ? ' · Approval window closed' : '';
  return `${e.cycleLabel || e.cycleKey}${window}${closed}`;
}

/** GPS KM: road km between GPS hits, or "pending road distance" (never a straight-line guess). */
export function roadKmText(e: ExpenseCycleFields, format: (n: number) => string = (n) => n.toFixed(2)): string {
  if (e.roadDistanceStatus === 'pending') {
    return `${format(e.trackedDistanceKm ?? 0)} + pending road distance (${e.roadDistancePendingSegments || 0})`;
  }
  if (e.roadDistanceStatus === 'none') return 'No GPS hits';
  return format(e.trackedDistanceKm ?? 0);
}
