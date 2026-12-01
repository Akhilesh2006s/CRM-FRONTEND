'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { apiRequest } from '@/lib/api'
import { toast } from 'sonner'

type School = {
  dcOrderId: string
  schoolCode: string
  schoolName: string
  schoolPhone: string
  contactPerson: string
  contactMobile: string
  alternateContactPerson?: string
  alternateContactMobile?: string
  address?: string
  area?: string
  city?: string
  zone?: string
  leadLocation?: { latitude: number; longitude: number; address?: string } | null
  bdeName?: string
}

/**
 * V1.2 §8.1-8.2 My Schools: the client schools of the BDEs assigned to this trainer, with the
 * school phone, code, name, the location captured when the lead was created and the contact person.
 * Check-in and the feedback form are on the app (Attendance → Field Day).
 */
export default function TrainerMySchoolsPage() {
  const [schools, setSchools] = useState<School[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    apiRequest<School[]>('/trainers/me/schools')
      .then(setSchools)
      .catch((e: any) => toast.error(e?.message || 'Failed to load your schools'))
      .finally(() => setLoading(false))
  }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return schools
    return schools.filter((s) => [s.schoolName, s.schoolCode, s.city, s.area, s.contactPerson].some((v) => String(v || '').toLowerCase().includes(t)))
  }, [schools, q])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">My Schools</h1>
        <p className="text-sm text-neutral-500">
          Client schools of the BDEs assigned to you. Check in at the school and submit the feedback form (PDF) from the app: Attendance → Field Day. One feedback form per day.
        </p>
      </div>
      <Input placeholder="Search school, code, area or contact" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-md" />
      {loading ? (
        <div className="text-sm text-neutral-500">Loading…</div>
      ) : shown.length === 0 ? (
        <Card className="p-4 text-sm text-neutral-500">
          {schools.length === 0 ? 'No schools yet. Admin assigns BDEs to you; their client schools appear here.' : 'No school matches the search.'}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {shown.map((s) => (
            <Card key={s.dcOrderId} className="p-4 space-y-1 text-sm">
              <div className="text-base font-semibold">{s.schoolName}</div>
              <div><span className="text-neutral-500">School code:</span> {s.schoolCode || '—'}</div>
              <div>
                <span className="text-neutral-500">School phone:</span>{' '}
                {s.schoolPhone ? <a className="text-blue-600" href={`tel:${s.schoolPhone}`}>{s.schoolPhone}</a> : '—'}
              </div>
              <div>
                <span className="text-neutral-500">Contact person:</span> {s.contactPerson || '—'}
                {s.contactMobile ? <> · <a className="text-blue-600" href={`tel:${s.contactMobile}`}>{s.contactMobile}</a></> : null}
              </div>
              {s.alternateContactPerson ? (
                <div><span className="text-neutral-500">Other contact:</span> {s.alternateContactPerson}{s.alternateContactMobile ? ` · ${s.alternateContactMobile}` : ''}</div>
              ) : null}
              <div>
                <span className="text-neutral-500">Location (from the lead):</span>{' '}
                {s.leadLocation ? (
                  <a
                    className="text-blue-600"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://www.google.com/maps/search/?api=1&query=${s.leadLocation.latitude},${s.leadLocation.longitude}`}
                  >
                    {s.leadLocation.latitude.toFixed(5)}, {s.leadLocation.longitude.toFixed(5)}
                  </a>
                ) : (
                  'Not captured'
                )}
              </div>
              <div><span className="text-neutral-500">Address:</span> {[s.leadLocation?.address || s.address, s.area, s.city].filter(Boolean).join(', ') || '—'}</div>
              <div className="text-xs text-neutral-500">{[s.zone, s.bdeName ? `BDE: ${s.bdeName}` : ''].filter(Boolean).join(' · ')}</div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
