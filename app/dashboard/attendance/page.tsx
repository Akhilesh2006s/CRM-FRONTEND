'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { PeriodFilter, type Period, currentMonthPeriod, overlapsPeriod, periodLabel, ymd, leaveDaysInPeriod, presentDaysInPeriod } from '@/components/PeriodFilter'
import { formatLeaveDays } from '@/lib/leaveTypes'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Link from 'next/link'
import { apiRequest } from '@/lib/api'
import { TEAM_ATTENDANCE_ROLES } from '@/lib/access'
import { usePermissions } from '@/components/permissions/PermissionsProvider'
import { toast } from 'sonner'

type AttendanceRow = {
  _id: string
  startTime?: string
  endTime?: string
  attendanceReason?: string
  town?: string
  mode?: 'office' | 'field'
  officeName?: string
  checkoutMode?: 'office' | 'field' | null
  reviewStatus?: 'none' | 'pending' | 'approved' | 'rejected'
  reviewRemarks?: string
  /** Sunday / company holiday worked (earns a comp-off once End Day is done). */
  holidayWorked?: boolean
  holidayName?: string
  compOffEarned?: boolean
}

const REVIEW_LABELS: Record<string, string> = {
  pending: 'Waiting for review',
  approved: 'Review approved',
  rejected: 'Review rejected',
}

const REASONS: Array<{ value: string; label: string }> = [
  { value: 'office', label: 'Office' },
  { value: 'employee', label: 'Sales' },
  { value: 'collection', label: 'Collection' },
  { value: 'service', label: 'Service' },
  { value: 'training', label: 'Training' },
  { value: 'other', label: 'Other' },
]

function when(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
}

/** Shrink a camera photo to a small JPEG data URL (the API stores it as the check-in photo). */
function photoToDataUrl(file: File, maxSide = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', 0.8))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read the photo'))
    }
    img.src = url
  })
}

function currentPosition(): Promise<{ latitude: number; longitude: number; accuracy?: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is not available in this browser'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      () => reject(new Error('Allow location access to check in or out')),
      { enableHighAccuracy: true, timeout: 15000 }
    )
  })
}

export default function MyAttendancePage() {
  const { user } = usePermissions()
  const [rows, setRows] = useState<AttendanceRow[]>([])
  const [active, setActive] = useState<AttendanceRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ attendanceReason: 'office', town: '', pincode: '', remarks: '' })
  const [photo, setPhoto] = useState('')
  const [exitPhoto, setExitPhoto] = useState('')
  // Opens on this month; the filter picks another month, one date or a date range.
  const [period, setPeriod] = useState<Period>(() => currentMonthPeriod())
  const shown = useMemo(() => rows.filter((r) => overlapsPeriod(period, r.startTime, r.startTime)), [rows, period])
  const [leaves, setLeaves] = useState<{ status?: string; startDate?: string; endDate?: string; dayType?: string; allocation?: { date: string; fraction: number }[] }[]>([])
  const presentDays = useMemo(() => presentDaysInPeriod(rows, period), [rows, period])
  const leaveSum = useMemo(() => {
    const sum = (st: string) => leaves.filter((l) => (l.status || 'Pending') === st).reduce((n, l) => n + leaveDaysInPeriod(l, period), 0)
    return { approved: sum('Approved'), pending: sum('Pending') }
  }, [leaves, period])
  useEffect(() => {
    if (!user?._id) return
    apiRequest<typeof leaves>(`/leaves?employeeId=${user._id}`).then((l) => setLeaves(Array.isArray(l) ? l : [])).catch(() => setLeaves([]))
  }, [user?._id])

  const load = useCallback(async () => {
    try {
      // The server compares in UTC, so ask from the day before and keep local dates when showing.
      const from = new Date(`${period.from}T00:00:00`)
      from.setDate(from.getDate() - 1)
      const [history, current] = await Promise.all([
        apiRequest<AttendanceRow[]>(`/attendance/history?fromDate=${ymd(from)}&toDate=${period.to}`),
        apiRequest<{ attendance: AttendanceRow | null; isActive: boolean }>('/attendance/current'),
      ])
      setRows(Array.isArray(history) ? history : [])
      setActive(current?.isActive ? current.attendance : null)
      setError('')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance')
    } finally {
      setLoading(false)
    }
  }, [period])

  useEffect(() => {
    load()
  }, [load])

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return setPhoto('')
    try {
      setPhoto(await photoToDataUrl(file))
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not read the photo')
    }
  }

  const onExitPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return setExitPhoto('')
    try {
      setExitPhoto(await photoToDataUrl(file))
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Could not read the photo')
    }
  }

  const checkIn = async () => {
    if (!photo) return toast.error('Take a photo to check in')
    if (!form.town.trim() || !/^\d{6}$/.test(form.pincode.trim())) {
      return toast.error('Enter your town and a 6-digit pincode')
    }
    setBusy(true)
    try {
      const position = await currentPosition()
      const res = await apiRequest<{ message?: string }>('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          town: form.town.trim(),
          pincode: form.pincode.trim(),
          remarks: form.remarks.trim() || undefined,
          photo,
          ...position,
        }),
      })
      toast.success(res?.message || 'Checked in')
      setPhoto('')
      await load()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Check-in failed')
    } finally {
      setBusy(false)
    }
  }

  // Check-out takes an exit photo and the location: office days end in the office, field days in the field.
  const checkOut = async () => {
    if (!exitPhoto) return toast.error('Take the exit photo to check out')
    if (!window.confirm('Are you sure you want to end the day?')) return
    setBusy(true)
    try {
      const position = await currentPosition()
      const res = await apiRequest<{ message?: string; needsReview?: boolean }>('/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({ photo: exitPhoto, ...position }),
      })
      if (res?.needsReview) toast.warning(res.message || 'Sent for review')
      else toast.success(res?.message || 'Checked out')
      setExitPhoto('')
      await load()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Check-out failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">Attendance</h1>
        <p className="text-sm text-neutral-600 mt-1">Check in when you start work and check out when you finish. Your check-in history is below.</p>
        {user && TEAM_ATTENDANCE_ROLES.has(user.role) && (
          <Link href="/dashboard/employees/attendance" className="mt-2 inline-block text-sm font-medium text-sky-700 underline">
            View your team&apos;s attendance →
          </Link>
        )}
      </div>

      {!loading && (
        <Card className="p-5 space-y-4 max-w-2xl">
          {active ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-green-700">Checked in</div>
                <div className="text-sm text-neutral-600">
                  Since {when(active.startTime)}{active.town ? ` · ${active.town}` : ''}
                  {' · '}
                  {active.mode === 'office' ? `Office${active.officeName ? `: ${active.officeName}` : ''}` : 'Field'}
                </div>
                <p className="mt-1 text-xs text-neutral-500">
                  {active.mode === 'office'
                    ? 'End the day inside the office. Ending it elsewhere goes to review.'
                    : 'End the day in the field. Ending it at the office goes to review.'}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <Label htmlFor="exitPhoto">Exit photo *</Label>
                  <Input id="exitPhoto" type="file" accept="image/*" capture="user" className="mt-1 bg-white" onChange={onExitPhoto} />
                </div>
                {exitPhoto && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={exitPhoto} alt="Exit photo" className="h-16 w-16 rounded border object-cover" />
                )}
                <Button onClick={checkOut} disabled={busy} className="bg-red-600 hover:bg-red-700 text-white">
                  {busy ? 'Ending…' : 'End Day'}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="font-semibold text-neutral-900">Start Day</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="reason">Reason *</Label>
                  <select
                    id="reason"
                    className="mt-1 h-10 w-full rounded-md border bg-white px-2 text-sm"
                    value={form.attendanceReason}
                    onChange={(e) => setForm({ ...form, attendanceReason: e.target.value })}
                  >
                    {REASONS.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="photo">Photo *</Label>
                  <Input id="photo" type="file" accept="image/*" capture="user" className="mt-1 bg-white" onChange={onPhoto} />
                </div>
                <div>
                  <Label htmlFor="town">Town *</Label>
                  <Input id="town" className="mt-1 bg-white" value={form.town} onChange={(e) => setForm({ ...form, town: e.target.value })} />
                </div>
                <div>
                  <Label htmlFor="pincode">Pincode *</Label>
                  <Input id="pincode" inputMode="numeric" maxLength={6} className="mt-1 bg-white" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })} />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="remarks">Remarks</Label>
                  <Input id="remarks" className="mt-1 bg-white" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
                </div>
              </div>
              {photo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="Check-in photo" className="h-24 w-24 rounded border object-cover" />
              )}
              <p className="text-xs text-neutral-500">
                Your location is recorded when you check in. Within 200 m of an office it is an office day; anywhere else is a field day.
              </p>
              <Button onClick={checkIn} disabled={busy} className="bg-green-600 hover:bg-green-700 text-white">
                {busy ? 'Starting…' : 'Start Day'}
              </Button>
            </>
          )}
        </Card>
      )}

      <PeriodFilter value={period} onChange={(p) => { setLoading(true); setPeriod(p) }} />
      <Card className="p-0 overflow-x-auto">
        {!loading && !error && (
          <div className="px-4 pt-3">
            <div className="text-sm font-semibold text-neutral-900">Summary · {periodLabel(period)}</div>
            <div className="mt-2 grid grid-cols-2 gap-3 max-w-md">
              <div><div className="text-xs uppercase text-neutral-500">Total present days</div><div className="text-xl font-semibold text-emerald-700">{presentDays}</div></div>
              <div>
                <div className="text-xs uppercase text-neutral-500">Leaves</div>
                <div className="text-xl font-semibold text-amber-700">{formatLeaveDays(leaveSum.approved)}</div>
                {leaveSum.pending > 0 && <div className="text-xs text-neutral-500">+ {formatLeaveDays(leaveSum.pending)} pending</div>}
              </div>
            </div>
          </div>
        )}
        {loading && <p className="p-4 text-sm">Loading…</p>}
        {error && <p className="p-4 text-sm text-red-600">{error}</p>}
        {!loading && !error && shown.length === 0 && <p className="p-4 text-sm text-neutral-600">No attendance in this period.</p>}
        {!loading && shown.length > 0 && (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-neutral-100">
                <th className="py-2 px-3 text-left">Check in</th>
                <th className="py-2 px-3 text-left">Check out</th>
                <th className="py-2 px-3 text-left">Type</th>
                <th className="py-2 px-3 text-left">Reason</th>
                <th className="py-2 px-3 text-left">Town</th>
                <th className="py-2 px-3 text-left">Review</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row._id} className="border-t">
                  <td className="py-2 px-3">
                    {when(row.startTime)}
                    {row.holidayWorked && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className="text-xs rounded bg-amber-50 text-amber-800 px-2 py-0.5">Holiday Worked · {row.holidayName}</span>
                        {row.compOffEarned && <span className="text-xs rounded bg-emerald-50 text-emerald-700 px-2 py-0.5">Comp-Off Earned</span>}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-3">{when(row.endTime)}</td>
                  <td className="py-2 px-3">
                    {row.mode === 'office' ? 'Office' : 'Field'}
                    {row.checkoutMode && row.checkoutMode !== (row.mode || 'field') ? ` → ${row.checkoutMode === 'office' ? 'Office' : 'Field'}` : ''}
                  </td>
                  <td className="py-2 px-3">{REASONS.find((r) => r.value === row.attendanceReason)?.label || row.attendanceReason || '—'}</td>
                  <td className="py-2 px-3">{row.town || '—'}</td>
                  <td className="py-2 px-3">
                    {row.reviewStatus && row.reviewStatus !== 'none' ? (
                      <span className={row.reviewStatus === 'rejected' ? 'text-red-600' : row.reviewStatus === 'pending' ? 'text-amber-600' : 'text-green-700'}>
                        {REVIEW_LABELS[row.reviewStatus]}
                        {row.reviewRemarks ? `: ${row.reviewRemarks}` : ''}
                      </span>
                    ) : '—'}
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
