'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiRequest } from '@/lib/api'
import { toast } from 'sonner'

type Person = { _id: string; name?: string; empCode?: string; role?: string; zone?: string }
type End = { latitude?: number; longitude?: number; at?: string; eventType?: string }
type Segment = {
  _id: string
  employeeId: Person | null
  day: string
  seq: number
  from?: End
  to?: End
  status: 'pending' | 'failed' | 'ok'
  error?: string
  attempts?: number
  lastAttemptAt?: string
}

const EVENT_LABELS: Record<string, string> = {
  start_day: 'Start Day',
  end_day: 'End Day',
  lead_submit: 'Lead submit',
  expense_submit: 'Expense submit',
  leave_submit: 'Leave submit',
  visit_submit: 'Visit submit',
  school_entry: 'School check-in',
  school_exit: 'School check-out',
  form_submit: 'Form submit',
  payment_submit: 'Payment submit',
  sample_request_submit: 'Sample request submit',
  stock_return_submit: 'Return submit',
  dc_submit: 'DC submit',
  lead_close: 'Lead close',
  feedback_submit: 'Feedback submit',
  warehouse_submit: 'Warehouse receipt submit',
  reconcile_submit: 'Return reconcile submit',
  dc_raise: 'DC raise',
  dc_po_submit: 'PO submit',
  dc_grid_submit: 'DC grid submit',
  dc_delivery: 'DC delivery submit',
  sale_submit: 'Sale submit',
  training_request_submit: 'Training request submit',
  expense_resubmit: 'Expense resubmit',
  empdc_return: 'Employee kit return',
  lead_update: 'Lead update',
  lead_convert: 'Convert to client',
}

type GpsFailure = {
  _id: string
  employeeId: Person | null
  day: string
  eventType: string
  refModel?: string
  status: 'failed' | 'denied' | 'timeout' | 'unavailable' | 'stale'
  errorMessage?: string
  recordedAt: string
  capturedAt?: string
}
const FAILURE_LABELS: Record<GpsFailure['status'], string> = {
  failed: 'Failed',
  denied: 'Permission denied',
  timeout: 'Timed out',
  unavailable: 'Not available',
  stale: 'Stale fix (older than 2 min)',
}
const dateTime = (v?: string) =>
  v
    ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
    : '—'
const time = (v?: string) =>
  v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }) : '—'
const point = (e?: End) =>
  e && Number.isFinite(e.latitude) ? `${Number(e.latitude).toFixed(5)}, ${Number(e.longitude).toFixed(5)}` : '—'

/**
 * Daily distance exceptions (spec 3.4): road-distance segments between GPS hits that the routing
 * provider could not measure. They are not counted in the day's km until measured; retry here.
 */
export default function DistanceExceptionsPage() {
  const [tab, setTab] = useState<'distance' | 'gps'>('distance')
  return (
    <div className="space-y-4">
      <div className="flex gap-2 border-b">
        {([
          ['distance', 'Distance exceptions'],
          ['gps', 'GPS capture failures'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-2 text-sm -mb-px border-b-2 ${tab === key ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-neutral-600'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'distance' ? <DistanceExceptionsTab /> : <GpsFailuresTab />}
    </div>
  )
}

/** GPS hits whose location could not be captured (or only an old fix): spec 3.3, GPS-05. */
function GpsFailuresTab() {
  const [rows, setRows] = useState<GpsFailure[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams()
      if (status) q.set('status', status)
      if (fromDate) q.set('fromDate', fromDate)
      if (toDate) q.set('toDate', toDate)
      setRows(await apiRequest<GpsFailure[]>(`/tracking/gps-failures?${q.toString()}`))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load GPS capture failures')
    } finally {
      setLoading(false)
    }
  }, [status, fromDate, toDate])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">GPS capture failures</h1>
        <p className="text-sm text-neutral-600">
          Submissions where the phone or browser could not give a location (or only a fix older than 2 minutes). These
          hits are kept for audit but never used as a position or for distance. Default: the last 7 days.
        </p>
      </div>
      <Card className="p-4 flex flex-wrap gap-3 items-end">
        <label className="text-sm">
          <span className="block text-neutral-600 mb-1">Status</span>
          <select className="border rounded px-2 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All failures</option>
            {(Object.keys(FAILURE_LABELS) as GpsFailure['status'][]).map((k) => (
              <option key={k} value={k}>
                {FAILURE_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-neutral-600 mb-1">From</span>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="block text-neutral-600 mb-1">To</span>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </label>
        <Button variant="outline" onClick={() => void load()}>
          Refresh
        </Button>
      </Card>
      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left">
            <tr>
              <th className="p-2">When</th>
              <th className="p-2">Employee</th>
              <th className="p-2">Submission</th>
              <th className="p-2">Status</th>
              <th className="p-2">Reason</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="p-4 text-neutral-500" colSpan={5}>
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td className="p-4 text-neutral-500" colSpan={5}>
                  No GPS capture failures.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="border-t align-top">
                  <td className="p-2 whitespace-nowrap">
                    {dateTime(r.recordedAt)}
                    {r.capturedAt ? <div className="text-xs text-neutral-500">Fix from {dateTime(r.capturedAt)}</div> : null}
                  </td>
                  <td className="p-2">
                    {r.employeeId?.name || '—'}
                    {r.employeeId?.empCode ? ` (${r.employeeId.empCode})` : ''}
                  </td>
                  <td className="p-2">{EVENT_LABELS[r.eventType] || r.eventType}</td>
                  <td className="p-2">
                    <span className={r.status === 'stale' ? 'text-amber-700 font-medium' : 'text-red-700 font-medium'}>
                      {FAILURE_LABELS[r.status] || r.status}
                    </span>
                  </td>
                  <td className="p-2 text-xs text-neutral-700 max-w-xs">{r.errorMessage || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

function DistanceExceptionsTab() {
  const [rows, setRows] = useState<Segment[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<'' | 'pending' | 'failed'>('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams()
      if (status) q.set('status', status)
      if (fromDate) q.set('fromDate', fromDate)
      if (toDate) q.set('toDate', toDate)
      setRows(await apiRequest<Segment[]>(`/tracking/distance-exceptions?${q.toString()}`))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load distance exceptions')
    } finally {
      setLoading(false)
    }
  }, [status, fromDate, toDate])

  useEffect(() => {
    void load()
  }, [load])

  const retry = async (id: string) => {
    setBusy(id)
    try {
      await apiRequest(`/tracking/distance-exceptions/${id}/retry`, { method: 'POST' })
      toast.success('Road distance measured')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Routing still unavailable')
    } finally {
      setBusy(null)
      void load()
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Distance Exceptions</h1>
        <p className="text-sm text-neutral-600">
          Road distance between consecutive GPS hits that could not be calculated. These segments are not counted in the
          day&apos;s km (shown as &quot;pending road distance&quot;) until they are measured. Pending segments are retried
          automatically; failed ones stopped after 5 attempts and need a manual retry.
        </p>
      </div>
      <Card className="p-4 flex flex-wrap gap-3 items-end">
        <label className="text-sm">
          <span className="block text-neutral-600 mb-1">Status</span>
          <select
            className="border rounded px-2 py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value as '' | 'pending' | 'failed')}
          >
            <option value="">Pending and failed</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-neutral-600 mb-1">From</span>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="block text-neutral-600 mb-1">To</span>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </label>
        <Button variant="outline" onClick={() => void load()}>
          Refresh
        </Button>
      </Card>
      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left">
            <tr>
              <th className="p-2">Day</th>
              <th className="p-2">Employee</th>
              <th className="p-2">Segment</th>
              <th className="p-2">From</th>
              <th className="p-2">To</th>
              <th className="p-2">Status</th>
              <th className="p-2">Reason</th>
              <th className="p-2" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="p-4 text-neutral-500" colSpan={8}>
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td className="p-4 text-neutral-500" colSpan={8}>
                  No distance exceptions.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="border-t align-top">
                  <td className="p-2 whitespace-nowrap">{r.day}</td>
                  <td className="p-2">
                    {r.employeeId?.name || '—'}
                    {r.employeeId?.empCode ? ` (${r.employeeId.empCode})` : ''}
                  </td>
                  <td className="p-2">X{r.seq}</td>
                  <td className="p-2">
                    <div>
                      {EVENT_LABELS[r.from?.eventType || ''] || r.from?.eventType || '—'} · {time(r.from?.at)}
                    </div>
                    <div className="text-xs text-neutral-500">{point(r.from)}</div>
                  </td>
                  <td className="p-2">
                    <div>
                      {EVENT_LABELS[r.to?.eventType || ''] || r.to?.eventType || '—'} · {time(r.to?.at)}
                    </div>
                    <div className="text-xs text-neutral-500">{point(r.to)}</div>
                  </td>
                  <td className="p-2">
                    <span className={r.status === 'failed' ? 'text-red-700 font-medium' : 'text-amber-700 font-medium'}>
                      {r.status === 'failed' ? 'Failed' : 'Pending'}
                    </span>
                    <div className="text-xs text-neutral-500">{r.attempts || 0} attempt(s)</div>
                  </td>
                  <td className="p-2 text-xs text-neutral-700 max-w-xs">{r.error || '—'}</td>
                  <td className="p-2">
                    <Button size="sm" variant="outline" disabled={busy === r._id} onClick={() => void retry(r._id)}>
                      {busy === r._id ? 'Retrying…' : 'Retry'}
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}
