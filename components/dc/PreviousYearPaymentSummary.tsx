'use client'

import { useEffect, useState } from 'react'
import { apiRequest } from '@/lib/api'

/** V1.2 §4.2 — previous-year payment figures for a renewal school (information only, no threshold). */
export type PreviousYearSummary = {
  previousYear: string
  currentYear: string
  isRenewal: boolean
  billed: number
  /** billed minus BDE returns (credit notes), RET-07 */
  billable?: number
  paid: number
  creditNotes: number
  netPaid: number
  pendingAmount: number
  balance: number
  pct: number | null
  schoolCode?: string
  message?: string
  payments: Array<{
    _id: string
    amount: number
    status: string
    paymentMethod?: string
    paymentDate?: string
    financialYear?: string
    creditNote?: boolean
    refNo?: string
  }>
}

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

export function previousYearLine(s: PreviousYearSummary | null): string {
  if (!s) return ''
  if (!s.isRenewal) return `Previous year (${s.previousYear}): no deal — new school`
  return `Previous year (${s.previousYear}): billable ${inr(s.billable ?? s.billed)}, paid ${inr(s.netPaid)}${s.pct === null ? '' : ` (${s.pct}%)`}`
}

export function PreviousYearPaymentSummary({ dcId, compact = false }: { dcId: string; compact?: boolean }) {
  const [data, setData] = useState<PreviousYearSummary | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let alive = true
    setData(null)
    setError('')
    apiRequest<PreviousYearSummary>(`/dc/${dcId}/previous-year-summary`)
      .then((d) => { if (alive) setData(d) })
      .catch((e: any) => { if (alive) setError(e?.message || 'Previous-year payments unavailable') })
    return () => { alive = false }
  }, [dcId])

  if (error) return <span className="text-gray-500 font-semibold">Previous year: {error}</span>
  if (!data) return <span className="text-gray-500 font-semibold">Previous year: loading…</span>

  return (
    <span className="text-red-700 font-semibold">
      <strong>{previousYearLine(data)}</strong>
      {data.isRenewal && !compact && (
        <>
          {' '}
          <button type="button" className="underline text-xs text-blue-700" onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide breakdown' : 'Breakdown'}
          </button>
          {open && (
            <span className="block mt-2 text-xs font-normal text-gray-800 border rounded p-2 bg-gray-50">
              <span className="block">Billed: {inr(data.billed)} · Returns (credit notes): {inr(data.creditNotes)} · Billable: {inr(data.billable ?? data.billed)} · Paid (approved): {inr(data.paid)}</span>
              <span className="block">Pending / on hold: {inr(data.pendingAmount)} · Balance: {inr(data.balance)}</span>
              {data.payments.length > 0 ? (
                <span className="block mt-1">
                  {data.payments.map((p) => (
                    <span key={p._id} className="block">
                      {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString('en-IN') : '-'} · {inr(p.amount)} · {p.creditNote ? 'Credit note' : p.paymentMethod || '-'} · {p.status}
                      {p.refNo ? ` · Ref ${p.refNo}` : ''}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="block mt-1">No payments recorded for {data.previousYear}.</span>
              )}
              <span className="block mt-1 text-gray-500">For information only — the Senior Coordinator decides; there is no fixed % rule.</span>
            </span>
          )}
        </>
      )}
    </span>
  )
}
