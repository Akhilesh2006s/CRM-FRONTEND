'use client'

/** V1.2 §9 — stock-return list with a server-side status filter (labels shared with the app). */
import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { RETURN_STATUS_FILTERS, returnStatusLabel, returnStatusTone } from '@/lib/returnStatus'

export type ReturnLine = {
  _id: string
  product: string
  class?: string
  level?: string
  subject?: string
  productCategory?: string
  specs?: string
  sentQty?: number
  soldQty?: number
  returnQty?: number
  receivedQty?: number
  receivedRecorded?: boolean
  damagedQty?: number
  discrepancyQty?: number
  usableQty?: number
  billableQty?: number
  creditQty?: number
  condition?: string
  batchLot?: string
  storageLocation?: string
  reason?: string
}

export type ReturnDoc = {
  _id: string
  returnId?: string
  status: string
  statusLabel?: string
  customerName?: string
  schoolCode?: string
  executiveName?: string
  lrNumber?: string
  lrDate?: string
  returnDate?: string
  createdAt?: string
  sentBackReason?: string
  adminRemarks?: string
  dcId?: { _id: string; dc_code?: string } | string
  products?: ReturnLine[]
  totalSentQty?: number
  totalReturnQty?: number
  totalReceivedQty?: number
  totalDamagedQty?: number
  totalDiscrepancyQty?: number
  totalUsableQty?: number
  totalBillableQty?: number
  creditNoteValue?: number
  returnValue?: number
}

export const dcCodeOf = (r: ReturnDoc) => (typeof r.dcId === 'object' && r.dcId ? r.dcId.dc_code || '' : '')
export const sentOf = (l: ReturnLine) => Number(l.sentQty ?? l.soldQty ?? 0)

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${returnStatusTone(status)}`}>
      {label || returnStatusLabel(status)}
    </span>
  )
}

type Column = { header: string; cell: (r: ReturnDoc) => React.ReactNode; className?: string }

type Props = {
  endpoint: string
  defaultStatus?: string
  columns: Column[]
  actions: (r: ReturnDoc, reload: () => void) => React.ReactNode
  reloadKey?: number
}

export function ReturnsTable({ endpoint, defaultStatus = '', columns, actions, reloadKey = 0 }: Props) {
  const [status, setStatus] = useState(defaultStatus)
  const [items, setItems] = useState<ReturnDoc[]>([])
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const sep = endpoint.includes('?') ? '&' : '?'
      const data = await apiRequest<ReturnDoc[]>(`${endpoint}${status ? `${sep}status=${encodeURIComponent(status)}` : ''}`)
      setItems(Array.isArray(data) ? data : [])
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load returns')
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [endpoint, status])

  useEffect(() => {
    void load()
  }, [load, reloadKey])

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-neutral-600">Status</span>
        <Select value={status || 'all'} onValueChange={(v) => setStatus(v === 'all' ? '' : v)}>
          <SelectTrigger className="w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            {RETURN_STATUS_FILTERS.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          Refresh
        </Button>
        <span className="text-sm text-neutral-500">{items.length} return(s)</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-neutral-600">
              <th className="py-2 px-3">Return Date</th>
              <th className="py-2 px-3">School</th>
              <th className="py-2 px-3">DC</th>
              <th className="py-2 px-3">LR No</th>
              {columns.map((c) => (
                <th key={c.header} className={`py-2 px-3 ${c.className || ''}`}>
                  {c.header}
                </th>
              ))}
              <th className="py-2 px-3">Status</th>
              <th className="py-2 px-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={columns.length + 6} className="py-6 text-center text-neutral-500">
                  Loading...
                </td>
              </tr>
            )}
            {!loading && items.length === 0 && (
              <tr>
                <td colSpan={columns.length + 6} className="py-6 text-center text-neutral-500">
                  No returns
                </td>
              </tr>
            )}
            {!loading &&
              items.map((r) => (
                <tr key={r._id} className="border-b hover:bg-neutral-50">
                  <td className="py-2 px-3 whitespace-nowrap">
                    {r.returnDate || r.createdAt ? new Date(r.returnDate || r.createdAt || '').toLocaleDateString('en-IN') : '-'}
                  </td>
                  <td className="py-2 px-3">
                    <div className="font-medium">{r.customerName || '-'}</div>
                    <div className="text-xs text-neutral-500">{r.schoolCode || ''}</div>
                  </td>
                  <td className="py-2 px-3">{dcCodeOf(r) || '-'}</td>
                  <td className="py-2 px-3">{r.lrNumber || '-'}</td>
                  {columns.map((c) => (
                    <td key={c.header} className={`py-2 px-3 ${c.className || ''}`}>
                      {c.cell(r)}
                    </td>
                  ))}
                  <td className="py-2 px-3">
                    <StatusBadge status={r.status} label={r.statusLabel} />
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">{actions(r, () => void load())}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
