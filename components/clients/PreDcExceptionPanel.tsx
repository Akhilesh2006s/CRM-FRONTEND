'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

/**
 * V1.2 §4.3 — Payments, Returns, Sub-DC and Employee DC / Sample requests open after DC completion.
 * Admin, Super Admin and Senior Coordinator may grant a "Pre-DC exception" (reason required).
 */
export const POST_DC_MODULE_LABELS: Record<string, string> = {
  payments: 'Payments',
  returns: 'Returns',
  sub_dc: 'Sub-DC',
  samples: 'Employee DC / Sample requests',
}
export const PRE_DC_LOCKED_MESSAGE = 'Available after DC completion — ask Admin / Senior Coordinator for a pre-DC exception'

type Override = {
  _id: string
  modules: string[]
  reason: string
  byName?: string
  role?: string
  at?: string
  revokedAt?: string
  revokedByName?: string
  dcOrderId?: string
}
export type PostDcStatus = {
  completed: boolean
  modules: Record<string, { allowed: boolean; viaOverride: boolean }>
  overrides: Override[]
  canGrant: boolean
  message: string
}

type Order = { _id: string; dc_code?: string; status?: string; year?: string; createdAt?: string }

const when = (v?: string) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

/** Small hook other pages can use to disable gated actions. */
export function usePostDcStatus(ref: { schoolCode?: string; dcOrderId?: string; dcId?: string }) {
  const [status, setStatus] = useState<PostDcStatus | null>(null)
  const query = new URLSearchParams(
    Object.entries(ref).filter(([, v]) => v) as [string, string][]
  ).toString()
  const reload = useCallback(() => {
    if (!query) return
    apiRequest<PostDcStatus>(`/dc-orders/post-dc-status?${query}`).then(setStatus).catch(() => setStatus(null))
  }, [query])
  useEffect(() => { reload() }, [reload])
  return { status, reload }
}

export default function PreDcExceptionPanel({ schoolCode, orders }: { schoolCode?: string; orders: Order[] }) {
  const deals = useMemo(() => orders.filter((o) => o.status !== 'saved'), [orders])
  const [orderId, setOrderId] = useState('')
  useEffect(() => {
    if (!orderId && deals.length) setOrderId(deals[0]._id)
  }, [deals, orderId])
  const ref = schoolCode ? { schoolCode } : { dcOrderId: orderId }
  const { status, reload } = usePostDcStatus(ref)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [modules, setModules] = useState<string[]>(Object.keys(POST_DC_MODULE_LABELS))
  const [busy, setBusy] = useState(false)

  if (!status || !deals.length) return null
  const active = status.overrides.filter((o) => !o.revokedAt)

  const grant = async () => {
    if (!reason.trim()) {
      toast.error('A reason is required for a pre-DC exception.')
      return
    }
    if (!modules.length) {
      toast.error('Select at least one module.')
      return
    }
    setBusy(true)
    try {
      await apiRequest(`/dc-orders/${orderId}/pre-dc-override`, { method: 'POST', body: JSON.stringify({ reason: reason.trim(), modules }) })
      toast.success('Pre-DC exception granted')
      setOpen(false)
      setReason('')
      reload()
    } catch (e: any) {
      toast.error(e?.message || 'Could not grant the exception')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (o: Override) => {
    setBusy(true)
    try {
      await apiRequest(`/dc-orders/${o.dcOrderId || orderId}/pre-dc-override`, { method: 'DELETE', body: JSON.stringify({ reason: 'Revoked' }) })
      toast.success('Pre-DC exception revoked')
      reload()
    } catch (e: any) {
      toast.error(e?.message || 'Could not revoke the exception')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded border bg-white p-3 md:col-span-2">
      <h3 className="mb-2 font-semibold text-sky-800">After-DC modules</h3>
      <p className="text-sm mb-2">
        DC completed: <strong className={status.completed ? 'text-green-700' : 'text-amber-700'}>{status.completed ? 'Yes' : 'Not yet'}</strong>
      </p>
      <div className="flex flex-wrap gap-2 mb-2">
        {Object.entries(POST_DC_MODULE_LABELS).map(([key, label]) => {
          const m = status.modules[key]
          return (
            <span
              key={key}
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${m?.allowed ? 'bg-green-100 text-green-700' : 'bg-neutral-100 text-neutral-600'}`}
              title={m?.allowed ? '' : PRE_DC_LOCKED_MESSAGE}
            >
              {label}: {m?.allowed ? (m.viaOverride ? 'open (pre-DC exception)' : 'open') : 'locked'}
            </span>
          )
        })}
      </div>
      {!status.completed && active.length === 0 && <p className="text-xs text-neutral-500 mb-2">{PRE_DC_LOCKED_MESSAGE}</p>}
      {active.map((o) => (
        <div key={o._id} className="text-sm border rounded p-2 mb-2 bg-amber-50">
          <div><strong>Pre-DC exception</strong> · {o.modules.map((m) => POST_DC_MODULE_LABELS[m] || m).join(', ')}</div>
          <div className="text-xs text-neutral-700">Reason: {o.reason}</div>
          <div className="text-xs text-neutral-500">By {o.byName || '—'}{o.role ? ` (${o.role})` : ''} · {when(o.at)}</div>
          {status.canGrant && (
            <Button size="sm" variant="outline" className="mt-1" disabled={busy} onClick={() => revoke(o)}>Revoke</Button>
          )}
        </div>
      ))}
      {status.canGrant && !status.completed && (
        open ? (
          <div className="space-y-2 border rounded p-2">
            {deals.length > 1 && (
              <label className="block text-xs">
                Deal
                <select className="ml-2 border rounded px-1 py-0.5" value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                  {deals.map((d) => <option key={d._id} value={d._id}>{d.dc_code || d._id}{d.year ? ` · ${d.year}` : ''} · {d.status}</option>)}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-3 text-sm">
              {Object.entries(POST_DC_MODULE_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={modules.includes(key)}
                    onChange={(e) => setModules((prev) => (e.target.checked ? [...prev, key] : prev.filter((m) => m !== key)))}
                  />
                  {label}
                </label>
              ))}
            </div>
            <Textarea placeholder="Reason (required) — e.g. advance payment received before DC" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex gap-2">
              <Button size="sm" disabled={busy} onClick={grant}>Grant pre-DC exception</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Pre-DC exception</Button>
        )
      )}
    </div>
  )
}
