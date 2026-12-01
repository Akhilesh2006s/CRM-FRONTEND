'use client'

/**
 * V1.2 §9.1/9.2 — BDE stock return built from an existing DC.
 * Sent Qty, school and book details come from the server (GET /stock-returns/dc-source/:dcId); the
 * user only enters Return Qty per row + LR number. Used by the BDE returns page (create / edit a
 * Draft or Sent Back return) and by Completed DC (Admin / BDE).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { captureSubmitGps } from '@/lib/submitGps'

type CompletedDcRow = {
  _id: string
  dcId?: string
  schoolName?: string
}

type DcSource = {
  dcId: string
  dcCode?: string
  schoolName?: string
  schoolCode?: string
  zone?: string
  completedAt?: string
  totalSentQty?: number
  /** DC not completed yet, listed because of an active pre-DC exception for returns (DC-04). */
  viaPreDcException?: boolean
}

type SourceRow = {
  dcLineKey: string
  product: string
  class?: string
  level?: string
  subject?: string
  productCategory?: string
  specs?: string
  sentQty: number
  alreadyReturnedQty: number
  maxReturnQty: number
}

type SourceDetail = {
  dcId: string
  customerName?: string
  schoolCode?: string
  dcCode?: string
  lrNo?: string
  rows: SourceRow[]
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Completed DC row (opens straight on that DC). */
  row?: CompletedDcRow | null
  /** Edit an existing Draft / Sent Back return. */
  returnId?: string | null
  onSuccess?: () => void
}

const today = () => new Date().toISOString().slice(0, 10)

export default function StockReturnFromCompletedDcDialog({ open, onOpenChange, row, returnId, onSuccess }: Props) {
  const [sources, setSources] = useState<DcSource[]>([])
  const [search, setSearch] = useState('')
  const [dcId, setDcId] = useState('')
  const [detail, setDetail] = useState<SourceDetail | null>(null)
  const [qty, setQty] = useState<Record<string, string>>({})
  const [reason, setReason] = useState<Record<string, string>>({})
  const [lrNumber, setLrNumber] = useState('')
  const [lrDate, setLrDate] = useState('')
  const [returnDate, setReturnDate] = useState(today())
  const [remarks, setRemarks] = useState('')
  const [sentBackReason, setSentBackReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  // V1.2: one requestId per new return; a double click / retry never creates a second return.
  const newRequestId = () =>
    typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `ret-${Date.now()}-${Math.random().toString(36).slice(2)}`
  const requestIdRef = useRef<string>(newRequestId())

  const reset = () => {
    requestIdRef.current = newRequestId()
    setSources([])
    setSearch('')
    setDcId('')
    setDetail(null)
    setQty({})
    setReason({})
    setLrNumber('')
    setLrDate('')
    setReturnDate(today())
    setRemarks('')
    setSentBackReason('')
  }

  const loadDetail = async (id: string, excludeReturnId?: string | null) => {
    setLoading(true)
    try {
      const qs = excludeReturnId ? `?excludeReturnId=${encodeURIComponent(excludeReturnId)}` : ''
      const d = await apiRequest<SourceDetail>(`/stock-returns/dc-source/${id}${qs}`)
      setDetail(d)
      setDcId(id)
      return d
    } catch (e: any) {
      toast.error(e?.message || 'Could not load the DC')
      setDetail(null)
      return null
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) {
      reset()
      return
    }
    let cancelled = false
    const init = async () => {
      if (returnId) {
        try {
          const ret = await apiRequest<any>(`/stock-returns/${returnId}`)
          if (cancelled) return
          const id = String(ret?.dcId?._id || ret?.dcId || '')
          setLrNumber(ret?.lrNumber || '')
          setLrDate(ret?.lrDate ? String(ret.lrDate).slice(0, 10) : '')
          setReturnDate(ret?.returnDate ? String(ret.returnDate).slice(0, 10) : today())
          setRemarks(ret?.remarks || '')
          setSentBackReason(ret?.status === 'Sent Back' ? ret?.sentBackReason || '' : '')
          const q: Record<string, string> = {}
          const r: Record<string, string> = {}
          for (const p of ret?.products || []) {
            if (p.dcLineKey) {
              q[p.dcLineKey] = String(p.returnQty ?? '')
              r[p.dcLineKey] = p.reason || ''
            }
          }
          setQty(q)
          setReason(r)
          if (id) await loadDetail(id, returnId)
          else toast.error('This return has no DC reference; create a new return from the DC.')
        } catch (e: any) {
          toast.error(e?.message || 'Could not load the return')
        }
        return
      }
      const fromRow = row?.dcId
      if (fromRow) {
        const d = await loadDetail(String(fromRow))
        if (d?.lrNo && !cancelled) setLrNumber(d.lrNo)
        return
      }
      try {
        const list = await apiRequest<DcSource[]>(`/stock-returns/dc-sources`)
        if (!cancelled) setSources(Array.isArray(list) ? list : [])
      } catch (e: any) {
        toast.error(e?.message || 'Could not load your completed DCs')
      }
    }
    void init()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, returnId, row?.dcId])

  const filteredSources = useMemo(() => {
    const s = search.trim().toLowerCase()
    if (!s) return sources.slice(0, 50)
    return sources
      .filter((x) => [x.schoolName, x.schoolCode, x.dcCode].some((v) => String(v || '').toLowerCase().includes(s)))
      .slice(0, 50)
  }, [sources, search])

  const lines = detail?.rows || []
  const totalReturn = lines.reduce((s, l) => s + (Number(qty[l.dcLineKey]) || 0), 0)

  const buildPayload = (status: 'Draft' | 'Submitted') => ({
    dcId,
    status,
    lrNumber: lrNumber.trim(),
    lrDate: lrDate || undefined,
    returnDate,
    remarks: remarks.trim(),
    products: lines
      .filter((l) => Number(qty[l.dcLineKey]) > 0)
      .map((l) => ({ dcLineKey: l.dcLineKey, returnQty: Number(qty[l.dcLineKey]), reason: reason[l.dcLineKey] || '' })),
  })

  const validate = (submit: boolean) => {
    if (!dcId) return 'Select the DC this return is for.'
    for (const l of lines) {
      const raw = qty[l.dcLineKey]
      if (raw === undefined || raw === '') continue
      const n = Number(raw)
      if (!Number.isInteger(n) || n < 0) return `Return quantity for ${l.product} must be a whole number, 0 or more.`
      if (n > l.maxReturnQty) return `Return quantity for ${l.product} cannot exceed ${l.maxReturnQty} (sent ${l.sentQty}, already returned ${l.alreadyReturnedQty}).`
    }
    if (submit && totalReturn <= 0) return 'Enter a return quantity for at least one book.'
    if (submit && !lrNumber.trim()) return 'LR number is required to submit the return.'
    return null
  }

  const save = async (status: 'Draft' | 'Submitted') => {
    const err = validate(status === 'Submitted')
    if (err) {
      toast.error(err)
      return
    }
    setSaving(true)
    try {
      let gps: unknown
      if (status === 'Submitted') {
        // GPS hit for this Submit (spec 3.3); a failed capture is sent as such and shown, never blocks.
        const captured = await captureSubmitGps()
        if (captured.warning) toast.warning(captured.warning)
        gps = captured.gps
      }
      const body = JSON.stringify({ ...buildPayload(status), ...(gps ? { gps } : {}) })
      if (returnId) await apiRequest(`/stock-returns/${returnId}`, { method: 'PUT', body })
      else
        await apiRequest(`/stock-returns/executive`, {
          method: 'POST',
          body: JSON.stringify({ ...buildPayload(status), ...(gps ? { gps } : {}), requestId: requestIdRef.current }),
        })
      toast.success(status === 'Submitted' ? 'Return submitted to the warehouse' : 'Return saved as draft')
      onOpenChange(false)
      onSuccess?.()
    } catch (e: any) {
      toast.error(e?.message || 'Failed to save the return')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{returnId ? 'Edit Stock Return' : 'New Stock Return'}</DialogTitle>
          <DialogDescription>
            Pick the DC, enter the Return Qty for each book and the LR number. Sent Qty comes from the DC and cannot be changed.
          </DialogDescription>
        </DialogHeader>

        {sentBackReason && (
          <div className="rounded border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800">
            Sent back: {sentBackReason}
          </div>
        )}

        {!detail && !returnId && !row?.dcId && (
          <div className="space-y-2">
            <Label>Select DC</Label>
            <Input placeholder="Search school name, school code or DC no." value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="max-h-72 overflow-y-auto rounded border divide-y">
              {filteredSources.length === 0 && <div className="p-3 text-sm text-neutral-500">No completed DCs found.</div>}
              {filteredSources.map((s) => (
                <button
                  key={s.dcId}
                  type="button"
                  className="w-full text-left p-3 hover:bg-neutral-50"
                  onClick={async () => {
                    const d = await loadDetail(s.dcId)
                    if (d?.lrNo) setLrNumber(d.lrNo)
                  }}
                >
                  <div className="font-medium">{s.schoolName || '-'}</div>
                  <div className="text-xs text-neutral-500">
                    {s.schoolCode || '-'} | DC {s.dcCode || '-'} | Sent {s.totalSentQty ?? 0}
                    {s.viaPreDcException ? ' | Pre-DC exception' : ''}
                    {s.completedAt ? ` | Completed ${new Date(s.completedAt).toLocaleDateString('en-IN')}` : ''}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {loading && <div className="py-6 text-center text-sm text-neutral-500">Loading DC...</div>}

        {detail && !loading && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border bg-neutral-50 p-3 text-sm">
              <div>
                <div className="font-medium">{detail.customerName || '-'}</div>
                <div className="text-neutral-500">
                  {detail.schoolCode || '-'} | DC {detail.dcCode || '-'}
                </div>
              </div>
              {!returnId && !row?.dcId && (
                <Button variant="outline" size="sm" onClick={() => { setDetail(null); setDcId(''); setQty({}) }}>
                  Change DC
                </Button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-neutral-600">
                    <th className="py-2 px-2">Book</th>
                    <th className="py-2 px-2">Class / Level</th>
                    <th className="py-2 px-2 text-right">Sent Qty</th>
                    <th className="py-2 px-2 text-right">Already Returned</th>
                    <th className="py-2 px-2 w-28">Return Qty</th>
                    <th className="py-2 px-2">Reason (optional)</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.dcLineKey} className="border-b">
                      <td className="py-2 px-2">
                        <div className="font-medium">{l.product}</div>
                        <div className="text-xs text-neutral-500">{[l.productCategory, l.subject, l.specs].filter(Boolean).join(' | ')}</div>
                      </td>
                      <td className="py-2 px-2">{[l.class, l.level].filter(Boolean).join(' / ') || '-'}</td>
                      <td className="py-2 px-2 text-right">{l.sentQty}</td>
                      <td className="py-2 px-2 text-right">{l.alreadyReturnedQty}</td>
                      <td className="py-2 px-2">
                        <Input
                          type="number"
                          min={0}
                          max={l.maxReturnQty}
                          step={1}
                          value={qty[l.dcLineKey] ?? ''}
                          disabled={l.maxReturnQty <= 0}
                          onChange={(e) => setQty((p) => ({ ...p, [l.dcLineKey]: e.target.value }))}
                        />
                      </td>
                      <td className="py-2 px-2">
                        <Input value={reason[l.dcLineKey] ?? ''} onChange={(e) => setReason((p) => ({ ...p, [l.dcLineKey]: e.target.value }))} />
                      </td>
                    </tr>
                  ))}
                  {lines.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-4 text-center text-neutral-500">No books on this DC.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="text-right text-sm text-neutral-600">Total Return Qty: {totalReturn}</div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <Label>LR Number *</Label>
                <Input value={lrNumber} onChange={(e) => setLrNumber(e.target.value)} placeholder="Lorry receipt number" />
              </div>
              <div>
                <Label>LR Date</Label>
                <Input type="date" value={lrDate} onChange={(e) => setLrDate(e.target.value)} />
              </div>
              <div>
                <Label>Return Date</Label>
                <Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
              </div>
            </div>
            <div>
              <Label>Remarks</Label>
              <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="outline" onClick={() => save('Draft')} disabled={saving || !detail}>
            Save Draft
          </Button>
          <Button onClick={() => save('Submitted')} disabled={saving || !detail}>
            {saving ? 'Saving...' : 'Submit'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
