'use client'

/**
 * V1.2 §9.3 — Warehouse Manager / Executive blind receipt: school/DC/book details, Sent Qty and LR
 * are shown; the BDE Return Qty is never sent by the server. The warehouse enters the physically
 * received quantity per line (0..Sent).
 */
import { useEffect, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { captureSubmitGps } from '@/lib/submitGps'
import { dcCodeOf, sentOf, StatusBadge, type ReturnDoc } from './ReturnsTable'

type Props = {
  returnId: string | null
  /** 'warehouse-manager' | 'warehouse-executive' — same blind view on both. */
  base: string
  onClose: () => void
  onDone: () => void
}

export function WarehouseReceiptDialog({ returnId, base, onClose, onDone }: Props) {
  const [doc, setDoc] = useState<ReturnDoc | null>(null)
  const [received, setReceived] = useState<Record<string, string>>({})
  const [condition, setCondition] = useState<Record<string, string>>({})
  const [remarks, setRemarks] = useState('')
  const [sendBackReason, setSendBackReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!returnId) {
      setDoc(null)
      return
    }
    apiRequest<ReturnDoc>(`/stock-returns/${base}/${returnId}`)
      .then((d) => {
        setDoc(d)
        const r: Record<string, string> = {}
        const c: Record<string, string> = {}
        for (const l of d.products || []) {
          r[l._id] = l.receivedRecorded ? String(l.receivedQty ?? 0) : ''
          c[l._id] = l.condition || ''
        }
        setReceived(r)
        setCondition(c)
        setRemarks('')
        setSendBackReason('')
      })
      .catch((e) => toast.error(e?.message || 'Failed to load return'))
  }, [returnId, base])

  const editable = doc?.status === 'Submitted'

  const payload = () =>
    (doc?.products || []).map((l) => ({
      _id: l._id,
      receivedQty: received[l._id] === '' ? undefined : Number(received[l._id]),
      condition: condition[l._id] || undefined,
    }))

  const check = (requireAll: boolean) => {
    for (const l of doc?.products || []) {
      const raw = received[l._id]
      if (raw === '' || raw === undefined) {
        if (requireAll) return `Enter the received quantity for ${l.product} (0 if none arrived)`
        continue
      }
      const n = Number(raw)
      if (!Number.isInteger(n) || n < 0) return `Received quantity for ${l.product} must be a whole number, 0 or more`
      if (n > sentOf(l)) return `Received quantity for ${l.product} cannot exceed the sent quantity (${sentOf(l)})`
    }
    return null
  }

  const run = async (path: string, body: object, ok: string) => {
    setBusy(true)
    try {
      let send: object = body
      if (path === 'warehouse-verify') {
        // GPS hit for this Submit (spec 3.3); a failed capture is sent as such and shown, never blocks.
        const { gps, warning: gpsWarning } = await captureSubmitGps()
        if (gpsWarning) toast.warning(gpsWarning)
        send = { ...body, gps }
      }
      await apiRequest(`/stock-returns/${doc!._id}/${path}`, { method: 'PUT', body: JSON.stringify(send) })
      toast.success(ok)
      onDone()
      onClose()
    } catch (e: any) {
      toast.error(e?.message || 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!returnId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record Received Quantity</DialogTitle>
          <DialogDescription>Count the books that physically arrived. Enter 0 for a book that did not arrive.</DialogDescription>
        </DialogHeader>
        {!doc ? (
          <div className="py-6 text-center text-sm text-neutral-500">Loading...</div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2 rounded border bg-neutral-50 p-3 text-sm md:grid-cols-4">
              <div><span className="text-neutral-500">School:</span> {doc.customerName || '-'}</div>
              <div><span className="text-neutral-500">School code:</span> {doc.schoolCode || '-'}</div>
              <div><span className="text-neutral-500">DC:</span> {dcCodeOf(doc) || '-'}</div>
              <div><span className="text-neutral-500">LR No:</span> {doc.lrNumber || '-'}</div>
              <div><span className="text-neutral-500">BDE:</span> {doc.executiveName || '-'}</div>
              <div><StatusBadge status={doc.status} label={doc.statusLabel} /></div>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-neutral-600">
                  <th className="py-2 px-2">Book</th>
                  <th className="py-2 px-2">Class / Level</th>
                  <th className="py-2 px-2 text-right">Sent Qty</th>
                  <th className="py-2 px-2 w-32">Received Qty</th>
                  <th className="py-2 px-2 w-40">Condition</th>
                </tr>
              </thead>
              <tbody>
                {(doc.products || []).map((l) => (
                  <tr key={l._id} className="border-b">
                    <td className="py-2 px-2">
                      <div className="font-medium">{l.product}</div>
                      <div className="text-xs text-neutral-500">{[l.productCategory, l.subject, l.specs].filter(Boolean).join(' | ')}</div>
                    </td>
                    <td className="py-2 px-2">{[l.class, l.level].filter(Boolean).join(' / ') || '-'}</td>
                    <td className="py-2 px-2 text-right">{sentOf(l)}</td>
                    <td className="py-2 px-2">
                      <Input
                        type="number"
                        min={0}
                        max={sentOf(l)}
                        step={1}
                        disabled={!editable}
                        value={received[l._id] ?? ''}
                        onChange={(e) => setReceived((p) => ({ ...p, [l._id]: e.target.value }))}
                      />
                    </td>
                    <td className="py-2 px-2">
                      <select
                        className="w-full rounded border px-2 py-1.5"
                        disabled={!editable}
                        value={condition[l._id] || ''}
                        onChange={(e) => setCondition((p) => ({ ...p, [l._id]: e.target.value }))}
                      >
                        <option value="">-</option>
                        {['Sellable', 'Marked by students', 'Wrong Print', 'Damaged', 'Expired'].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {editable && (
              <>
                <div>
                  <Label>Warehouse remarks</Label>
                  <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </div>
                <div className="rounded border border-orange-200 p-3 space-y-2">
                  <Label>Send back to BDE (wrong LR / wrong entries)</Label>
                  <Input placeholder="Reason" value={sendBackReason} onChange={(e) => setSendBackReason(e.target.value)} />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !sendBackReason.trim()}
                    onClick={() => run('send-back', { reason: sendBackReason.trim(), to: 'bde' }, 'Return sent back to the BDE')}
                  >
                    Send Back to BDE
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Close</Button>
          {editable && (
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const err = check(false)
                  if (err) return toast.error(err)
                  void run('warehouse-save', { products: payload(), whReturnRemarks: remarks || undefined }, 'Count saved')
                }}
              >
                Save
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  const err = check(true)
                  if (err) return toast.error(err)
                  void run('warehouse-verify', { products: payload(), whReturnRemarks: remarks || undefined }, 'Receipt recorded')
                }}
              >
                Submit Receipt
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
