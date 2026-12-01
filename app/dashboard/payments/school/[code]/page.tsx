'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { apiRequest } from '@/lib/api'

/** V1.2 §7 "School payments": one school's payments for the current and previous years. */
type YearRow = {
  year: string
  billed: number
  /** billed minus BDE returns (credit notes), RET-07 */
  billable?: number
  paid: number
  creditNotes: number
  pending: number
  netPaid: number
  balance: number
  pct: number | null
  payments: Array<{
    _id: string
    amount: number
    status: string
    paymentMethod?: string
    paymentDate?: string
    createdAt?: string
    financialYear?: string
    adjustmentType?: string
    refNo?: string
    referenceNumber?: string
    createdBy?: { name?: string } | string
    rejectionReason?: string
  }>
}
type SchoolPayments = { schoolCode: string; schoolName: string; currentYear: string; years: YearRow[] }

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const date = (v?: string) => (v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

export default function SchoolPaymentsPage() {
  const params = useParams<{ code: string }>()
  const code = decodeURIComponent(String(params?.code || ''))
  const [data, setData] = useState<SchoolPayments | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!code) return
    let alive = true
    apiRequest<SchoolPayments>(`/payments/school/${encodeURIComponent(code)}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e?.message || 'Could not load the school payments'))
    return () => { alive = false }
  }, [code])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900">School payments</h1>
          <p className="text-sm text-neutral-600">
            {data ? `${data.schoolName || '—'} · ${data.schoolCode}` : code} — current and previous years
          </p>
        </div>
        <Link href="/dashboard/payments/done" className="text-sky-700 underline text-sm">Back to payments</Link>
      </div>
      {error && <p className="text-red-600">{error}</p>}
      {!data && !error && <p className="text-neutral-500">Loading…</p>}
      {data && data.years.length === 0 && <Card className="p-4 text-neutral-500">No deals or payments for this school yet.</Card>}
      {data?.years.map((y) => (
        <Card key={y.year} className="p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <h2 className="text-lg font-semibold">
              {y.year}{y.year === data.currentYear ? ' (current year)' : ''}
            </h2>
            <div className="text-sm text-neutral-700 flex flex-wrap gap-3">
              <span>Billed: <strong>{inr(y.billed)}</strong></span>
              <span>Paid: <strong className="text-green-700">{inr(y.netPaid)}</strong>{y.pct !== null ? ` (${y.pct}%)` : ''}</span>
              {y.creditNotes !== 0 && <span>Returns (credit notes): {inr(y.creditNotes)} · Billable: <strong>{inr(y.billable ?? y.billed)}</strong></span>}
              {y.pending > 0 && <span>Pending / hold: {inr(y.pending)}</span>}
              <span>Balance: <strong className={y.balance > 0 ? 'text-red-600' : 'text-green-700'}>{inr(y.balance)}</strong></span>
            </div>
          </div>
          {y.payments.length === 0 ? (
            <p className="text-sm text-neutral-500">No payments recorded for {y.year}.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Ref No</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Entered by</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {y.payments.map((p) => (
                    <TableRow key={p._id}>
                      <TableCell>{date(p.paymentDate || p.createdAt)}</TableCell>
                      <TableCell className="text-right">{inr(p.amount)}</TableCell>
                      <TableCell>{p.adjustmentType === 'credit_note' ? 'Credit note' : p.paymentMethod || '—'}</TableCell>
                      <TableCell>{p.refNo || p.referenceNumber || '—'}</TableCell>
                      <TableCell>
                        {p.status}
                        {p.status === 'Rejected' && p.rejectionReason ? <span className="block text-xs text-red-600">{p.rejectionReason}</span> : null}
                      </TableCell>
                      <TableCell>{typeof p.createdBy === 'object' ? p.createdBy?.name || '—' : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      ))}
    </div>
  )
}
