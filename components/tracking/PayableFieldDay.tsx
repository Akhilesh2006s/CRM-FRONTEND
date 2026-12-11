'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { apiRequest } from '@/lib/api'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { lockedLabel, payableDayLines, quoteFields, type PayableDay, type RouteLeg, type RouteQuote, type Vehicle } from '@/mobile-view/src/lib/payableTravel'

type School = { schoolCode?: string; schoolName: string; leadId?: string }
type OpenVisit = School & { _id: string; inboundLeg?: RouteLeg; hasFeedbackForm?: boolean }
type Day = { fieldWorkAllowed: boolean; gpsPoints?: number; openVisit?: OpenVisit; summary?: { distanceKm?: number } }
type Assignment = { _id: string; schoolName: string; subject?: string; term?: string }

const getPosition = () => new Promise<GeolocationPosition>((resolve, reject) =>
  navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000 }))

export function PayableFieldDay({ trainer = false }: { trainer?: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const [day, setDay] = useState<Day>()
  const [route, setRoute] = useState<PayableDay>()
  const [query, setQuery] = useState('')
  const [schools, setSchools] = useState<School[]>([])
  const [school, setSchool] = useState<School>()
  const [vehicle, setVehicle] = useState<Vehicle>('Bike')
  const [preview, setPreview] = useState<{ key: string; quote: RouteQuote | null }>()
  const [revision, refresh] = useState(0)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const key = school ? `${school.schoolCode || school.schoolName}:${vehicle}:${revision}` : ''
  const current = preview?.key === key ? preview : undefined

  useEffect(() => {
    if (!expanded) return
    let live = true
    Promise.all([apiRequest<Day>('/field-day/today'), apiRequest<PayableDay>('/field-day/payable-route')])
      .then(([today, payable]) => { if (live) { setDay(today); setRoute(payable) } })
      .catch((error: Error) => { if (live) setMessage(error.message) })
    return () => { live = false }
  }, [expanded, revision])

  useEffect(() => {
    if (!expanded || school || !day?.fieldWorkAllowed || day.openVisit) return
    let live = true
    const timer = setTimeout(() => {
      apiRequest<School[]>(`/field-day/schools?q=${encodeURIComponent(query.trim())}`)
        .then((rows) => { if (live) setSchools(rows) })
        .catch((error: Error) => { if (live) { setSchools([]); setMessage(error.message) } })
    }, 350)
    return () => { live = false; clearTimeout(timer) }
  }, [day, expanded, query, school])

  useEffect(() => {
    if (!key || !school || !expanded) return
    let live = true
    if (!school.schoolCode || route?.status === 'unavailable') {
      setPreview({ key, quote: null })
      return
    }
    apiRequest<RouteQuote>('/field-day/visits/route-preview', {
      method: 'POST', body: JSON.stringify({ schoolCode: school.schoolCode, vehicle }),
    }).then((quote) => { if (live) setPreview({ key, quote }) })
      .catch((error: Error) => { if (live) setMessage(error.message) })
    return () => { live = false }
  }, [expanded, key, route?.status, school, vehicle])

  async function visit() {
    if (!day?.openVisit && (!school || !current)) return
    setBusy(true)
    setMessage('')
    try {
      const { coords } = await getPosition()
      const location = { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }
      const destination = day?.openVisit
      const saved = await apiRequest<{ inboundLeg?: RouteLeg }>(destination
        ? `/field-day/visits/${destination._id}/exit` : '/field-day/visits/entry', {
        method: 'POST',
        body: JSON.stringify(destination ? location : { ...school, ...location, ...quoteFields(current?.quote ?? null) }),
      })
      setSchool(undefined)
      setMessage(saved.inboundLeg ? lockedLabel(saved.inboundLeg) : 'Visit saved.')
      refresh((n) => n + 1)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save the visit. Verify location access and try again.')
      refresh((n) => n + 1)
    } finally { setBusy(false) }
  }

  return <Card className="p-4 space-y-3">
    <Button variant="outline" onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide My Field Day' : 'My Field Day'}</Button>
    {expanded && <>
      <div aria-live="polite">{message && <p className="text-sm">{message}</p>}</div>
      {route && route.status !== 'unavailable' && payableDayLines(route, day?.gpsPoints ? day.summary?.distanceKm : undefined).map((line, i) => <p key={i} className="text-sm">{line}</p>)}
      {day?.openVisit ? <>
        <p>{day.openVisit.schoolName} {day.openVisit.inboundLeg && lockedLabel(day.openVisit.inboundLeg)}</p>
        {trainer && !day.openVisit.hasFeedbackForm
          ? <TrainerActivity key={day.openVisit._id} visit={day.openVisit} onSaved={() => refresh((n) => n + 1)} />
          : <Button disabled={busy} onClick={visit}>Check out</Button>}
      </> : day?.fieldWorkAllowed ? <>
        <Input aria-label="Search schools" placeholder="Search schools" value={school?.schoolName ?? query}
          onChange={(e) => { setSchool(undefined); setQuery(e.target.value); setMessage(''); setSchools([]) }} />
        {school ? <>
          <label className="text-sm">Travel mode <select value={vehicle} onChange={(e) => setVehicle(e.target.value === 'Car' ? 'Car' : 'Bike')}>
            <option>Bike</option><option>Car</option>
          </select></label>
          <p className="text-sm">{current ? current.quote ? lockedLabel(current.quote.leg, true) : 'Route distance unavailable' : 'Waiting for route preview'}</p>
          <Button variant="outline" onClick={() => { setMessage(''); refresh((n) => n + 1) }}>Refresh preview</Button>
          <Button disabled={busy || !current} onClick={visit}>Check in</Button>
        </> : schools.map((item, i) => <Button key={i} variant="outline" onClick={() => setSchool(item)}>{item.schoolName}</Button>)}
      </> : day && <p className="text-sm">Start Day and obtain any required field-work approval before checking in.</p>}
    </>}
  </Card>
}

function TrainerActivity({ visit, onSaved }: { visit: OpenVisit; onSaved: () => void }) {
  const [type, setType] = useState('Training')
  const [assignments, setAssignments] = useState<{ trainings: Assignment[]; services: Assignment[] }>()
  const [linkedId, setLinkedId] = useState('')
  const [subject, setSubject] = useState('')
  const [term, setTerm] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let live = true
    apiRequest<NonNullable<typeof assignments>>(`/field-day/assignments?schoolCode=${encodeURIComponent(visit.schoolCode ?? '')}`)
      .then((rows) => { if (live) setAssignments(rows) })
      .catch(() => { if (live) setMessage('Could not load scheduled activities. You can enter the activity details.') })
    return () => { live = false }
  }, [visit.schoolCode])
  const choices = (type === 'Training' ? assignments?.trainings : assignments?.services) ?? []

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const file = data.get('feedback')
    if (!(file instanceof File) || !file.size) return
    setBusy(true)
    setMessage('')
    try {
      const feedbackForm = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('The feedback form could not be read.'))
        reader.readAsDataURL(file)
      })
      await apiRequest(`/field-day/visits/${visit._id}/activity`, {
        method: 'PUT',
        body: JSON.stringify({
          activityType: type, linkedId, subject, term, level: data.get('level'),
          participants: data.get('participants'), remarks: data.get('remarks'),
          feedbackForm, feedbackFormName: file.name,
        }),
      })
      onSaved()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save the activity.')
    } finally { setBusy(false) }
  }

  return <form onSubmit={save}>
    <fieldset disabled={busy} className="space-y-2">
      <label>Activity <select value={type} onChange={(event) => { setType(event.target.value); setLinkedId('') }}>
        <option>Training</option><option>Service</option>
      </select></label>
      {choices.length > 0 && <label>Scheduled activity <select value={linkedId} onChange={(event) => {
        const choice = choices.find((row) => row._id === event.target.value)
        setLinkedId(event.target.value)
        if (choice) { setSubject(choice.subject ?? ''); setTerm(choice.term ?? '') }
      }}>
        <option value="">Enter activity details</option>
        {choices.map((row) => <option key={row._id} value={row._id}>{row.schoolName} · {row.subject}</option>)}
      </select></label>}
      <label>Product or subject <Input required value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
      <label>Term <Input required value={term} onChange={(event) => setTerm(event.target.value)} /></label>
      {type === 'Training' && <>
        <label>Level <Input name="level" /></label>
        <label>Participants <Input name="participants" type="number" required min={1} /></label>
      </>}
      <label>Remarks <Input name="remarks" required /></label>
      <label>Feedback form <Input name="feedback" type="file" accept="image/*,application/pdf" required /></label>
      <Button type="submit" disabled={busy}>Save activity</Button>
      <p role="status">{message}</p>
    </fieldset>
  </form>
}
