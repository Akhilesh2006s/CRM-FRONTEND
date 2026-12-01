'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiRequest } from '@/lib/api'
import { formatEmployeeCode } from '@/lib/employeeCode'
import { toast } from 'sonner'

type Target = {
  _id: string
  bdeId?: { _id: string; name?: string; empCode?: string; zone?: string } | null
  periodMonth: number
  periodYear: number
  targetAmount: number
  targetUnits?: number
  notes?: string
  status: 'Submitted' | 'Acknowledged' | 'Withdrawn'
  acknowledgedBy?: { name?: string } | null
  reviewRemarks?: string
  createdAt?: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`

/** V1.2 §11.1: targets of the BDEs under this Zonal Manager / Regional Manager (Admin: all). */
export default function TeamTargetsPage() {
  const now = new Date()
  const [rows, setRows] = useState<Target[]>([])
  const [loading, setLoading] = useState(true)
  const [month, setMonth] = useState('')
  const [year, setYear] = useState(String(now.getFullYear()))

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (month) qs.set('month', month)
      if (year) qs.set('year', year)
      setRows(await apiRequest<Target[]>(`/sales-targets/team?${qs.toString()}`))
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load targets')
    } finally {
      setLoading(false)
    }
  }, [month, year])
  useEffect(() => {
    load()
  }, [load])

  const acknowledge = async (row: Target) => {
    const remarks = window.prompt('Remarks (optional)') ?? null
    if (remarks === null) return
    try {
      await apiRequest(`/sales-targets/${row._id}/acknowledge`, { method: 'PUT', body: JSON.stringify({ remarks }) })
      toast.success('Target acknowledged')
      load()
    } catch (e: any) {
      toast.error(e?.message || 'Could not acknowledge')
    }
  }

  const total = rows.filter((r) => r.status !== 'Withdrawn').reduce((s, r) => s + (Number(r.targetAmount) || 0), 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">Team Targets</h1>
        <p className="text-sm text-neutral-500">Targets initiated by the BDEs in your sales hierarchy.</p>
      </div>
      <Card className="p-4 flex flex-wrap items-end gap-3">
        <div>
          <Label>Month</Label>
          <select className="h-10 rounded-md border px-2 text-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">All months</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
        </div>
        <div>
          <Label>Year</Label>
          <Input className="w-28" type="number" value={year} onChange={(e) => setYear(e.target.value)} />
        </div>
        <div className="text-sm text-neutral-600 ml-auto">Total (excluding withdrawn): <span className="font-semibold">{money(total)}</span></div>
      </Card>
      <Card className="p-4 md:p-6 overflow-x-auto">
        {loading ? (
          <div className="text-sm text-neutral-500">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="text-sm text-neutral-500">No targets for this period.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="py-2 pr-3">BDE</th>
                <th className="py-2 pr-3">Zone</th>
                <th className="py-2 pr-3">Month</th>
                <th className="py-2 pr-3">Target amount</th>
                <th className="py-2 pr-3">Units</th>
                <th className="py-2 pr-3">Notes</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row._id} className="border-t">
                  <td className="py-2 pr-3">
                    {row.bdeId?.name || '—'}
                    {row.bdeId?.empCode ? <div className="text-xs text-neutral-500">{formatEmployeeCode(row.bdeId.empCode)}</div> : null}
                  </td>
                  <td className="py-2 pr-3">{row.bdeId?.zone || '—'}</td>
                  <td className="py-2 pr-3">{MONTHS[row.periodMonth - 1]} {row.periodYear}</td>
                  <td className="py-2 pr-3">{money(row.targetAmount)}</td>
                  <td className="py-2 pr-3">{row.targetUnits ?? '—'}</td>
                  <td className="py-2 pr-3">{row.notes || '—'}</td>
                  <td className="py-2 pr-3">
                    {row.status}
                    {row.status === 'Acknowledged' && row.acknowledgedBy?.name ? (
                      <div className="text-xs text-neutral-500">by {row.acknowledgedBy.name}{row.reviewRemarks ? ` · ${row.reviewRemarks}` : ''}</div>
                    ) : null}
                  </td>
                  <td className="py-2 text-right">
                    {row.status === 'Submitted' ? (
                      <Button size="sm" variant="outline" onClick={() => acknowledge(row)}>Acknowledge</Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
