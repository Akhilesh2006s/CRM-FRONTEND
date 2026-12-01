'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiRequest } from '@/lib/api'
import { displayRoleName } from '@/lib/roleLabels'
import { formatEmployeeCode } from '@/lib/employeeCode'
import { getCurrentUser } from '@/lib/auth'
import { isSuperAdmin } from '@/lib/permissions'
import { toast } from 'sonner'

type RosterRow = {
  _id: string
  startTime?: string
  endTime?: string
  /** pending = waiting for the manager (e.g. End Day done the next day). */
  reviewStatus?: string
  reviewReason?: string
  reviewRemarks?: string
  attendanceReason?: string
  town?: string
  pincode?: string
  latitude?: number
  longitude?: number
  source?: 'login_selfie' | 'manual'
  mode?: 'office' | 'field'
  remarks?: string
  /** Closed by the system at midnight (End Day not done). */
  autoClosed?: boolean
  correctedAt?: string
  correctionReason?: string
  employeeId?: { _id?: string; name?: string; empCode?: string; role?: string; zone?: string } | string
}

/** ISO instant -> 'YYYY-MM-DDTHH:mm' in India time (datetime-local input). */
const toLocalIST = (v?: string) => (v ? new Date(new Date(v).getTime() + 330 * 60000).toISOString().slice(0, 16) : '')
/** datetime-local (India time) -> ISO instant. */
const fromLocalIST = (v: string) => new Date(`${v}:00+05:30`).toISOString()

type Correction = { row: RosterRow; startTime: string; endTime: string; status: string; mode: string; remarks: string; reason: string }

function when(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
}

/** Today's date in India as yyyy-mm-dd. */
function todayIST() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10)
}

/** yyyy-mm-dd (India day) to the UTC instants the API filters on. */
function dayRange(day: string) {
  const start = new Date(`${day}T00:00:00+05:30`)
  return { from: start.toISOString(), to: new Date(start.getTime() + 86400000 - 1).toISOString() }
}

export default function AttendanceRosterPage() {
  const [rows, setRows] = useState<RosterRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [day, setDay] = useState(todayIST())
  const [selfie, setSelfie] = useState<{ row: RosterRow; photo: string | null; loading: boolean } | null>(null)
  // Spec 5.2: only Admin / Super Admin correct attendance (never their own); Coordinators and others only view.
  const [me, setMe] = useState<{ _id?: string; role?: string } | null>(null)
  const [correction, setCorrection] = useState<Correction | null>(null)
  const [saving, setSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  useEffect(() => {
    setMe((getCurrentUser() as { _id?: string; role?: string } | null) || null)
  }, [])
  const canCorrect = !!me && (isSuperAdmin(me as never) || me.role === 'Admin')
  const openCorrection = (row: RosterRow) =>
    setCorrection({
      row,
      startTime: toLocalIST(row.startTime),
      endTime: toLocalIST(row.endTime),
      status: row.reviewStatus || 'none',
      mode: row.mode || 'field',
      remarks: row.remarks || '',
      reason: '',
    })
  const saveCorrection = async () => {
    if (!correction) return
    if (correction.reason.trim().length < 5) {
      toast.error('Enter the reason for the correction (at least 5 characters).')
      return
    }
    const r = correction.row
    const body: Record<string, unknown> = { reason: correction.reason.trim() }
    if (correction.startTime && correction.startTime !== toLocalIST(r.startTime)) body.startTime = fromLocalIST(correction.startTime)
    if (correction.endTime && correction.endTime !== toLocalIST(r.endTime)) body.endTime = fromLocalIST(correction.endTime)
    if (correction.status !== (r.reviewStatus || 'none')) body.status = correction.status
    if (correction.mode !== (r.mode || 'field')) body.mode = correction.mode
    if (correction.remarks !== (r.remarks || '')) body.remarks = correction.remarks
    setSaving(true)
    try {
      await apiRequest(`/attendance/${r._id}/correct`, { method: 'PUT', body: JSON.stringify(body) })
      toast.success('Attendance corrected')
      setCorrection(null)
      setReloadKey((k) => k + 1)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not correct attendance')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const query = day ? `?fromDate=${encodeURIComponent(dayRange(day).from)}&toDate=${day}` : ''
        const data = await apiRequest<RosterRow[]>(`/attendance/roster${query}`)
        const { from, to } = day ? dayRange(day) : { from: '', to: '' }
        const list = Array.isArray(data) ? data : []
        setRows(day ? list.filter((r) => r.startTime && r.startTime >= from && r.startTime <= to) : list)
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load attendance')
      } finally {
        setLoading(false)
      }
    })()
  }, [day, reloadKey])

  const viewSelfie = async (row: RosterRow) => {
    setSelfie({ row, photo: null, loading: true })
    try {
      const res = await apiRequest<{ photo: string | null }>(`/attendance/${row._id}/photo`)
      setSelfie({ row, photo: res?.photo || null, loading: false })
    } catch {
      setSelfie({ row, photo: null, loading: false })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">Attendance</h1>
        <p className="text-sm text-neutral-600 mt-1">Super Admin, Admin and HR see every employee. A Product Manager sees their trainers, a Zonal Manager their BDEs, and a Coordinator the BDEs, trainers and Zonal Managers in their zones. Your own check-ins are under Attendance.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="day" className="text-sm font-medium text-neutral-700">Date</label>
          <Input id="day" type="date" allowPastDates value={day} onChange={(e) => setDay(e.target.value)} className="mt-1 w-44 bg-white" />
        </div>
        <Button variant="outline" size="sm" onClick={() => setDay(todayIST())}>Today</Button>
        <Button variant="outline" size="sm" onClick={() => setDay('')}>All recent</Button>
      </div>
      <Card className="p-0 overflow-x-auto">
        {loading && <p className="p-4 text-sm">Loading…</p>}
        {error && <p className="p-4 text-sm text-red-600">{error}</p>}
        {!loading && !error && rows.length === 0 && <p className="p-4 text-sm text-neutral-600">No attendance records.</p>}
        {!loading && rows.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-neutral-100">
                <th className="py-2 px-3 text-left">Employee code</th>
                <th className="py-2 px-3 text-left">Employee</th>
                <th className="py-2 px-3 text-left">Role</th>
                <th className="py-2 px-3 text-left">Zone</th>
                <th className="py-2 px-3 text-left">Status</th>
                <th className="py-2 px-3 text-left">Check in</th>
                <th className="py-2 px-3 text-left">Check out</th>
                <th className="py-2 px-3 text-left">Location</th>
                <th className="py-2 px-3 text-left">Reason</th>
                <th className="py-2 px-3 text-left">Selfie</th>
                {canCorrect && <th className="py-2 px-3 text-left">Correct</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const employee = typeof row.employeeId === 'object' && row.employeeId ? row.employeeId : null
                return (
                  <tr key={row._id} className="border-t">
                    <td className="py-2 px-3">{formatEmployeeCode(employee?.empCode)}</td>
                    <td className="py-2 px-3">{employee?.name || '—'}</td>
                    <td className="py-2 px-3">{employee?.role ? displayRoleName(employee.role) : '—'}</td>
                    <td className="py-2 px-3">{employee?.zone || '—'}</td>
                    <td className="py-2 px-3">
                      {row.reviewStatus === 'pending' ? (
                        <span className="font-medium text-amber-700" title={row.reviewReason || ''}>Review</span>
                      ) : row.reviewStatus === 'rejected' ? (
                        <span className="text-red-600" title={row.reviewRemarks || ''}>Rejected</span>
                      ) : row.endTime ? (
                        <span className="text-neutral-600">Checked out</span>
                      ) : (
                        <span className="text-green-700">Checked in</span>
                      )}
                      {row.autoClosed && <div className="text-xs text-amber-700">Auto-closed at midnight</div>}
                      {row.correctedAt && (
                        <div className="text-xs text-sky-700" title={row.correctionReason || ''}>
                          Corrected
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3">{when(row.startTime)}</td>
                    <td className="py-2 px-3">{when(row.endTime)}</td>
                    <td className="py-2 px-3">
                      {[row.town, row.pincode].filter(Boolean).join(' - ') || '—'}
                      {typeof row.latitude === 'number' && typeof row.longitude === 'number' && (
                        <a
                          className="ml-2 text-xs text-sky-700 underline"
                          href={`https://www.google.com/maps?q=${row.latitude},${row.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Map
                        </a>
                      )}
                    </td>
                    <td className="py-2 px-3">{row.attendanceReason || '—'}</td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <Button variant="link" size="sm" className="h-auto p-0 text-sky-700" onClick={() => viewSelfie(row)}>
                        View
                      </Button>
                      {row.source === 'login_selfie' && <span className="ml-2 text-xs text-green-700">App selfie</span>}
                    </td>
                    {canCorrect && (
                      <td className="py-2 px-3">
                        {employee?._id && employee._id === me?._id ? (
                          <span className="text-xs text-neutral-400">Own record</span>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => openCorrection(row)}>
                            Correct
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Dialog open={!!correction} onOpenChange={(open) => !open && setCorrection(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Correct attendance</DialogTitle>
            <DialogDescription>
              {correction && typeof correction.row.employeeId === 'object' ? correction.row.employeeId?.name : ''} · India time. The
              change and the reason are recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          {correction && (
            <div className="space-y-3 text-sm">
              <label className="block">
                <span className="text-neutral-600">Check in</span>
                <Input
                  type="datetime-local"
                  allowPastDates
                  value={correction.startTime}
                  onChange={(e) => setCorrection({ ...correction, startTime: e.target.value })}
                />
              </label>
              <label className="block">
                <span className="text-neutral-600">Check out</span>
                <Input
                  type="datetime-local"
                  allowPastDates
                  value={correction.endTime}
                  onChange={(e) => setCorrection({ ...correction, endTime: e.target.value })}
                />
              </label>
              <div className="flex gap-3">
                <label className="block flex-1">
                  <span className="text-neutral-600">Status</span>
                  <select
                    className="w-full border rounded px-2 py-2"
                    value={correction.status}
                    onChange={(e) => setCorrection({ ...correction, status: e.target.value })}
                  >
                    <option value="none">Counts (no review)</option>
                    <option value="pending">Review pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected (does not count)</option>
                  </select>
                </label>
                <label className="block flex-1">
                  <span className="text-neutral-600">Mode</span>
                  <select
                    className="w-full border rounded px-2 py-2"
                    value={correction.mode}
                    onChange={(e) => setCorrection({ ...correction, mode: e.target.value })}
                  >
                    <option value="office">Office</option>
                    <option value="field">Field</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="text-neutral-600">Remarks</span>
                <Input value={correction.remarks} onChange={(e) => setCorrection({ ...correction, remarks: e.target.value })} />
              </label>
              <label className="block">
                <span className="text-neutral-600">Reason for correction *</span>
                <Input value={correction.reason} onChange={(e) => setCorrection({ ...correction, reason: e.target.value })} />
              </label>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setCorrection(null)}>
                  Cancel
                </Button>
                <Button onClick={() => void saveCorrection()} disabled={saving}>
                  {saving ? 'Saving…' : 'Save correction'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!selfie} onOpenChange={(open) => !open && setSelfie(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selfie && typeof selfie.row.employeeId === 'object' && selfie.row.employeeId?.name ? selfie.row.employeeId.name : 'Check-in selfie'}
            </DialogTitle>
            <DialogDescription>
              {selfie ? `${when(selfie.row.startTime)} · ${[selfie.row.town, selfie.row.pincode].filter(Boolean).join(' - ')}` : ''}
            </DialogDescription>
          </DialogHeader>
          {selfie?.loading ? (
            <p className="text-sm text-neutral-600">Loading…</p>
          ) : selfie?.photo ? (
            <img src={selfie.photo} alt="Check-in selfie" className="w-full rounded border object-contain max-h-[70vh]" />
          ) : (
            <p className="text-sm text-neutral-600">No photo saved for this check-in.</p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
