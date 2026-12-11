'use client'

import { useEffect, useState } from 'react'
import { apiRequest } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { payableDayLines, type GpsInterval, type PayableDay } from '@/mobile-view/src/lib/payableTravel'

type Point = { latitude: number; longitude: number }
type Anchors = { fixedStart: Point | null; home: Point | null }
const keys = ['fixedStart', 'home'] as const

export function PayableAnchorsEditor({ employeeId }: { employeeId: string }) {
  const endpoint = `/field-day/payable-route-anchors/${employeeId}`
  const [open, setOpen] = useState(false)
  const [fields, setFields] = useState<string[]>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    let live = true
    apiRequest<Anchors>(endpoint).then((anchors) => {
      if (live) setFields(keys.flatMap((key) => [String(anchors[key]?.latitude ?? ''), String(anchors[key]?.longitude ?? '')]))
    }).catch((error: Error) => { if (live) setMessage(error.message) })
    return () => { live = false }
  }, [endpoint, open])

  async function save() {
    if (!fields) return
    setBusy(true)
    try {
      const body = Object.fromEntries(keys.map((key, i) => {
        const [lat, lng] = fields.slice(i * 2, i * 2 + 2).map((text) => text.trim())
        if (!lat && !lng) return [key, null]
        if (!lat || !lng || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) throw new Error('Enter both coordinates or clear both.')
        return [key, { latitude: Number(lat), longitude: Number(lng) }]
      }))
      await apiRequest(endpoint, { method: 'PUT', body: JSON.stringify(body) })
      setMessage('Saved for the next Start Day.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save anchors.') }
    finally { setBusy(false) }
  }

  return <div className="space-y-2">
    <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Payable-route anchors'}</Button>
    {open && <>
      {fields && keys.map((key, i) => <fieldset key={key} className="space-y-1">
        <legend>{key === 'fixedStart' ? 'Fixed start' : 'Return home'}</legend>
        {['Latitude', 'Longitude'].map((label, j) => <Input key={label} aria-label={`${key} ${label}`} placeholder={label}
          value={fields[i * 2 + j]} onChange={(e) => setFields(fields.map((value, n) => n === i * 2 + j ? e.target.value : value))} />)}
      </fieldset>)}
      {fields && <Button size="sm" disabled={busy} onClick={save}>Save anchors</Button>}
      <p className="text-sm" role="status">{message}</p>
    </>}
  </div>
}

const localInput = (value: string) => {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19)
}

export function PayableGpsReview({ employeeId, day, rawGpsKm }: { employeeId: string; day: string; rawGpsKm?: number }) {
  const [route, setRoute] = useState<PayableDay>()
  const [message, setMessage] = useState('')
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let live = true
    setRoute(undefined)
    apiRequest<PayableDay>(`/field-day/payable-route?date=${encodeURIComponent(day)}&employeeId=${encodeURIComponent(employeeId)}`)
      .then((value) => { if (live) setRoute(value) })
      .catch((error: Error) => { if (live) setMessage(error.message) })
    return () => { live = false }
  }, [employeeId, day, revision])
  if (route?.status === 'unavailable') return null
  return <section className="space-y-2 rounded border bg-white p-3 text-sm">
    <h3 className="font-semibold">Payable route and GPS review</h3>
    {message && <p role="status">{message}</p>}
    {route && payableDayLines(route, rawGpsKm).map((line, i) => <p key={i}>{line}</p>)}
    {route?.sessions?.filter((session) => session.endAt).map((session) => (
      <ReviewSession key={`${session.id}:${session.reviewedAt || ''}`} session={session}
        legacyLegs={route.legs.filter((leg) => leg.attendanceId === session.id && leg.legacyReviewEligible)}
        onSaved={() => { setMessage('GPS review saved.'); refresh((n) => n + 1) }} />
    ))}
  </section>
}

function ReviewSession({ session, legacyLegs, onSaved }: {
  session: NonNullable<PayableDay['sessions']>[number]; legacyLegs: PayableDay['legs']; onSaved: () => void
}) {
  const [intervals, setIntervals] = useState<GpsInterval[]>(() => session.personalIntervals.map((entry) => ({
    startAt: localInput(entry.startAt), endAt: localInput(entry.endAt),
  })))
  const [busy, setBusy] = useState(false)
  const [legacyVehicles, setLegacyVehicles] = useState(session.legacyVehicles ?? [])
  const [message, setMessage] = useState('')
  async function save() {
    setBusy(true)
    try {
      const personalIntervals = intervals.map((entry) => ({
        startAt: new Date(entry.startAt).toISOString(), endAt: new Date(entry.endAt).toISOString(),
      }))
      await apiRequest(`/field-day/payable-route/${session.id}/gps-review`, {
        method: 'PUT', body: JSON.stringify({ personalIntervals, legacyVehicles }),
      })
      onSaved()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save GPS review.') }
    finally { setBusy(false) }
  }
  return <details className="space-y-2">
    <summary>Session {new Date(session.startAt).toLocaleString()} · {session.reviewedAt ? 'Reviewed' : 'Unreviewed'}</summary>
    <p>Check the raw GPS trace and record every personal interval. Leave uncertain travel unreviewed.</p>
    {legacyLegs.map(({ visitId, schoolName }) => visitId && <label key={visitId} className="block">
      {schoolName || 'School'} verified travel mode <select disabled={busy}
        value={legacyVehicles.find((row) => row.visitId === visitId)?.vehicle ?? ''} onChange={(event) => {
          const vehicle = event.target.value
          const remaining = legacyVehicles.filter((row) => row.visitId !== visitId)
          setLegacyVehicles(vehicle === 'Bike' || vehicle === 'Car' ? [...remaining, { visitId, vehicle }] : remaining)
        }}>
        <option value="">Keep pending</option><option>Bike</option><option>Car</option>
      </select>
    </label>)}
    {intervals.map((entry, i) => <div className="flex flex-wrap gap-2" key={i}>
      {(['startAt', 'endAt'] as const).map((key) => <Input key={key} aria-label={key === 'startAt' ? 'Personal start' : 'Personal end'}
        type="datetime-local" step="1" value={entry[key]} onChange={(e) => setIntervals(intervals.map((row, n) => n === i ? { ...row, [key]: e.target.value } : row))} />)}
      <Button size="sm" variant="outline" onClick={() => setIntervals(intervals.filter((_, n) => n !== i))}>Remove interval</Button>
    </div>)}
    <Button size="sm" variant="outline" onClick={() => setIntervals([...intervals, { startAt: '', endAt: '' }])}>Add personal interval</Button>
    <Button size="sm" disabled={busy} onClick={save}>Confirm reviewed GPS</Button>
    {message && <p role="status">{message}</p>}
  </details>
}
