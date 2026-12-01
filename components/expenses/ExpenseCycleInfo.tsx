/**
 * Expense cycle + approval window (spec 13) and road-distance state (spec 3.4), from the fields the
 * API adds to every expense. Same labels as the app (mobile-view/src/components/ExpenseCycleInfo.tsx).
 */
export type ExpenseCycleFields = {
  cycleKey?: string
  cycleLabel?: string
  approvalWindowStart?: string | null
  approvalWindowEnd?: string | null
  approvalWindowState?: 'before' | 'open' | 'closed' | null
  roadDistanceStatus?: 'ok' | 'pending' | 'none'
  roadDistancePendingSegments?: number
  trackedDistanceKm?: number
}

const shortDay = (v?: string | null) =>
  v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'Asia/Kolkata' }) : ''

export function approvalWindowText(e: ExpenseCycleFields): string {
  if (!e.approvalWindowStart || !e.approvalWindowEnd) return ''
  return `Approve ${shortDay(e.approvalWindowStart)} – ${shortDay(e.approvalWindowEnd)}`
}

export function ExpenseCycleInfo({ expense }: { expense: ExpenseCycleFields }) {
  if (!expense.cycleKey) return <span>-</span>
  return (
    <div className="text-xs leading-5">
      <div className="font-medium">{expense.cycleLabel || expense.cycleKey}</div>
      <div className="text-neutral-500">{approvalWindowText(expense)}</div>
      {expense.approvalWindowState === 'closed' ? (
        <span className="inline-block mt-0.5 rounded bg-red-100 text-red-700 px-1.5 py-0.5 font-medium">
          Approval window closed
        </span>
      ) : null}
    </div>
  )
}

/** GPS KM cell: road km between GPS hits, or "pending road distance" (never a straight-line guess). */
export function roadKmText(e: ExpenseCycleFields, format: (n: number) => string = (n) => n.toFixed(2)): string {
  if (e.roadDistanceStatus === 'pending') {
    return `${format(e.trackedDistanceKm ?? 0)} + pending road distance (${e.roadDistancePendingSegments || 0})`
  }
  if (e.roadDistanceStatus === 'none') return 'No GPS hits'
  return format(e.trackedDistanceKm ?? 0)
}

/** Cycle keys for a filter: this cycle and the previous five. */
export function recentCycleKeys(now = new Date(), count = 6): { key: string; label: string }[] {
  const ist = new Date(now.getTime() + 330 * 60000)
  let y = ist.getUTCFullYear()
  let m = ist.getUTCMonth() + 1
  let c = ist.getUTCDate() <= 15 ? 1 : 2
  const out: { key: string; label: string }[] = []
  for (let i = 0; i < count; i += 1) {
    const key = `${y}-${String(m).padStart(2, '0')}-C${c}`
    const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
    out.push({ key, label: `Cycle ${c} - ${month} ${y}` })
    if (c === 2) c = 1
    else {
      c = 2
      m -= 1
      if (m === 0) {
        m = 12
        y -= 1
      }
    }
  }
  return out
}
