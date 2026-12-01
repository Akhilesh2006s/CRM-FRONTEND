'use client'

/**
 * V1.2 §9.4/9.5 — Admin / Super Admin reconciliation: both quantities, discrepancy (BDE − received,
 * recorded only, no approval), damaged entry; Complete adds usable stock (received − damaged) once and
 * credits the school once (billable = sent − BDE return).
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

type Props = { returnId: string | null; onClose: () => void; onDone: () => void }

export function AdminReconcileDialog({ returnId, onClose, onDone }: Props) {
  const [doc, setDoc] = useState<ReturnDoc | null>(null)
  const [damaged, setDamaged] = useState<Record<string, string>>({})
  const [noDamage, setNoDamage] = useState(false)
  const [remarks, setRemarks] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!returnId) {
      setDoc(null)
      return
    }
    apiRequest<ReturnDoc>(`/stock-returns/admin/${returnId}`)
      .then((d) => {
        setDoc(d)
        const m: Record<string, string> = {}
        for (const l of d.products || []) m[l._id] = d.status === 'Received' ? '' : String(l.damagedQty ?? 0)
        setDamaged(m)
        setNoDamage(false)
        setRemarks(d.adminRemarks || '')
        setReason('')
      })
      .catch((e) => toast.error(e?.message || 'Failed to load return'))
  }, [returnId])

  const editable = doc?.status === 'Received'
  const lines = doc?.products || []
  const dmg = (id: string) => (noDamage && (damaged[id] ?? '') === '' ? 0 : Number(damaged[id] || 0))
  const totals = lines.reduce(
    (t, l) => {
      const rec = Number(l.receivedQty || 0)
      const ret = Number(l.returnQty || 0)
      const d = editable ? dmg(l._id) : Number(l.damagedQty || 0)
      t.sent += sentOf(l)
      t.ret += ret
      t.rec += rec
      t.dmg += d
      t.disc += ret - rec
      t.usable += rec - d
      t.bill += sentOf(l) - ret
      return t
    },
    { sent: 0, ret: 0, rec: 0, dmg: 0, disc: 0, usable: 0, bill: 0 }
  )

  const act = async (path: string, body: object, ok: string) => {
    setBusy(true)
    try {
      let send: object = body
      if (path === 'admin-reconcile') {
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

  const complete = () => {
    for (const l of lines) {
      const raw = damaged[l._id]
      if ((raw === '' || raw === undefined) && !noDamage) return toast.error(`Enter the damaged quantity for ${l.product} (0 if none), or tick "No damage"`)
      const n = raw === '' || raw === undefined ? 0 : Number(raw)
      if (!Number.isInteger(n) || n < 0) return toast.error(`Damaged quantity for ${l.product} must be a whole number, 0 or more`)
      if (n > Number(l.receivedQty || 0)) return toast.error(`Damaged quantity for ${l.product} cannot exceed the received quantity (${l.receivedQty || 0})`)
    }
    void act(
      'admin-reconcile',
      {
        products: lines.map((l) => ({ _id: l._id, damagedQty: damaged[l._id] === '' ? undefined : Number(damaged[l._id]) })),
        confirmNoDamage: noDamage,
        adminRemarks: remarks,
      },
      'Return completed: usable stock added and school credited'
    )
  }

  return (
    <Dialog open={!!returnId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Return Reconciliation</DialogTitle>
          <DialogDescription>
            Discrepancy = BDE return − warehouse received (recorded, no approval needed). Usable = received − damaged (added to stock). Billable = sent − BDE return.
          </DialogDescription>
        </DialogHeader>
        {!doc ? (
          <div className="py-6 text-center text-sm text-neutral-500">Loading...</div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-2 rounded border bg-neutral-50 p-3 text-sm md:grid-cols-4">
              <div><span className="text-neutral-500">School:</span> {doc.customerName || '-'} ({doc.schoolCode || '-'})</div>
              <div><span className="text-neutral-500">DC:</span> {dcCodeOf(doc) || '-'}</div>
              <div><span className="text-neutral-500">LR No:</span> {doc.lrNumber || '-'}</div>
              <div><StatusBadge status={doc.status} label={doc.statusLabel} /></div>
              <div><span className="text-neutral-500">BDE:</span> {doc.executiveName || '-'}</div>
              {doc.status === 'Completed' && (
                <div><span className="text-neutral-500">School credit:</span> Rs {Number(doc.creditNoteValue || 0).toLocaleString('en-IN')}</div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-neutral-600">
                    <th className="py-2 px-2">Book</th>
                    <th className="py-2 px-2 text-right">Sent</th>
                    <th className="py-2 px-2 text-right">BDE Return</th>
                    <th className="py-2 px-2 text-right">Received</th>
                    <th className="py-2 px-2 text-right">Discrepancy</th>
                    <th className="py-2 px-2 w-28">Damaged</th>
                    <th className="py-2 px-2 text-right">Usable</th>
                    <th className="py-2 px-2 text-right">Billable</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => {
                    const rec = Number(l.receivedQty || 0)
                    const ret = Number(l.returnQty || 0)
                    const d = editable ? dmg(l._id) : Number(l.damagedQty || 0)
                    const disc = ret - rec
                    return (
                      <tr key={l._id} className="border-b">
                        <td className="py-2 px-2">
                          <div className="font-medium">{l.product}</div>
                          <div className="text-xs text-neutral-500">{[l.class, l.level, l.subject].filter(Boolean).join(' | ')}</div>
                        </td>
                        <td className="py-2 px-2 text-right">{sentOf(l)}</td>
                        <td className="py-2 px-2 text-right">{ret}</td>
                        <td className="py-2 px-2 text-right">{l.receivedRecorded === false && doc.status === 'Submitted' ? '-' : rec}</td>
                        <td className={`py-2 px-2 text-right ${disc !== 0 ? 'text-orange-700 font-medium' : ''}`}>{disc}</td>
                        <td className="py-2 px-2">
                          {editable ? (
                            <Input
                              type="number"
                              min={0}
                              max={rec}
                              step={1}
                              value={damaged[l._id] ?? ''}
                              placeholder={noDamage ? '0' : ''}
                              onChange={(e) => setDamaged((p) => ({ ...p, [l._id]: e.target.value }))}
                            />
                          ) : (
                            <span>{l.damagedQty ?? 0}</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right">{rec - d}</td>
                        <td className="py-2 px-2 text-right">{sentOf(l) - ret}</td>
                      </tr>
                    )
                  })}
                  <tr className="font-medium">
                    <td className="py-2 px-2">Total</td>
                    <td className="py-2 px-2 text-right">{totals.sent}</td>
                    <td className="py-2 px-2 text-right">{totals.ret}</td>
                    <td className="py-2 px-2 text-right">{totals.rec}</td>
                    <td className="py-2 px-2 text-right">{totals.disc}</td>
                    <td className="py-2 px-2">{totals.dmg}</td>
                    <td className="py-2 px-2 text-right">{totals.usable}</td>
                    <td className="py-2 px-2 text-right">{totals.bill}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {editable && (
              <>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={noDamage} onChange={(e) => setNoDamage(e.target.checked)} />
                  No damage (empty damaged fields count as 0)
                </label>
                <div>
                  <Label>Admin remarks</Label>
                  <Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
                </div>
              </>
            )}
            {(doc.status === 'Submitted' || doc.status === 'Received') && (
              <div className="rounded border border-orange-200 p-3 space-y-2">
                <Label>Send back (reason required)</Label>
                <Input placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={busy || !reason.trim()} onClick={() => act('send-back', { reason: reason.trim(), to: 'bde' }, 'Sent back to the BDE')}>
                    Send Back to BDE
                  </Button>
                  {doc.status === 'Received' && (
                    <Button variant="outline" size="sm" disabled={busy || !reason.trim()} onClick={() => act('send-back', { reason: reason.trim(), to: 'warehouse' }, 'Sent back to the warehouse for a recount')}>
                      Send Back to Warehouse (recount)
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Close</Button>
          {editable && (
            <Button onClick={complete} disabled={busy}>
              {busy ? 'Completing...' : 'Complete'}
            </Button>
          )}
          {doc?.status === 'Reconciling' && (
            <Button onClick={() => act('admin-reconcile', {}, 'Return completed')} disabled={busy}>
              Resume
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
