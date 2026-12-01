'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiRequest } from '@/lib/api'
import { toast } from 'sonner'

type Target = {
  _id: string
  periodMonth: number
  periodYear: number
  targetAmount: number
  targetUnits?: number
  notes?: string
  status: 'Submitted' | 'Acknowledged' | 'Withdrawn'
  acknowledgedBy?: { name?: string } | null
  acknowledgedAt?: string
  reviewRemarks?: string
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`

/** V1.2 §11.1: a BDE initiates their monthly target; only their sales hierarchy sees it. */
export default function MyTargetsPage() {
  const now = new Date()
  const [rows, setRows] = useState<Target[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<Target | null>(null)
  const [form, setForm] = useState({ periodMonth: now.getMonth() + 1, periodYear: now.getFullYear(), targetAmount: '', targetUnits: '', notes: '' })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setRows(await apiRequest<Target[]>('/sales-targets/mine'))
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load targets')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const reset = () => {
    setEditing(null)
    setForm({ periodMonth: now.getMonth() + 1, periodYear: now.getFullYear(), targetAmount: '', targetUnits: '', notes: '' })
  }

  const submit = async () => {
    setSaving(true)
    try {
      const body = JSON.stringify(form)
      if (editing) await apiRequest(`/sales-targets/${editing._id}`, { method: 'PUT', body })
      else await apiRequest('/sales-targets', { method: 'POST', body })
      toast.success(editing ? 'Target updated' : 'Target submitted')
      reset()
      load()
    } catch (e: any) {
      toast.error(e?.message || 'Could not save the target')
    } finally {
      setSaving(false)
    }
  }

  const withdraw = async (row: Target) => {
    if (!window.confirm('Withdraw this target?')) return
    try {
      await apiRequest(`/sales-targets/${row._id}`, { method: 'PUT', body: JSON.stringify({ withdraw: true }) })
      load()
    } catch (e: any) {
      toast.error(e?.message || 'Could not withdraw')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">My Targets</h1>
        <p className="text-sm text-neutral-500">Visible only to you, your Zonal Manager, Regional Manager and higher, Admin and Super Admin.</p>
      </div>
      <Card className="p-4 md:p-6 space-y-4">
        <div className="font-medium">{editing ? `Edit target · ${MONTHS[editing.periodMonth - 1]} ${editing.periodYear}` : 'New target'}</div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div>
            <Label>Month</Label>
            <select
              className="w-full h-10 rounded-md border px-2 text-sm"
              disabled={!!editing}
              value={form.periodMonth}
              onChange={(e) => setForm((f) => ({ ...f, periodMonth: Number(e.target.value) }))}
            >
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <Label>Year</Label>
            <Input type="number" disabled={!!editing} value={form.periodYear} onChange={(e) => setForm((f) => ({ ...f, periodYear: Number(e.target.value) }))} />
          </div>
          <div>
            <Label>Target amount (₹) *</Label>
            <Input type="number" min={0} value={form.targetAmount} onChange={(e) => setForm((f) => ({ ...f, targetAmount: e.target.value }))} />
          </div>
          <div>
            <Label>Target units</Label>
            <Input type="number" min={0} value={form.targetUnits} onChange={(e) => setForm((f) => ({ ...f, targetUnits: e.target.value }))} />
          </div>
          <div>
            <Label>Notes</Label>
            <Input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
        </div>
        <div className="flex gap-2">
          <Button onClick={submit} disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Submit target'}</Button>
          {editing ? <Button variant="outline" onClick={reset}>Cancel</Button> : null}
        </div>
      </Card>
      <Card className="p-4 md:p-6 overflow-x-auto">
        {loading ? (
          <div className="text-sm text-neutral-500">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="text-sm text-neutral-500">No targets yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500">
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
                  <td className="py-2 text-right whitespace-nowrap">
                    {row.status === 'Submitted' ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditing(row)
                            setForm({
                              periodMonth: row.periodMonth,
                              periodYear: row.periodYear,
                              targetAmount: String(row.targetAmount),
                              targetUnits: row.targetUnits == null ? '' : String(row.targetUnits),
                              notes: row.notes || '',
                            })
                          }}
                        >
                          Edit
                        </Button>{' '}
                        <Button size="sm" variant="outline" onClick={() => withdraw(row)}>Withdraw</Button>
                      </>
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
