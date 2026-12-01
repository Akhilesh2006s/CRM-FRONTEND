'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiRequest } from '@/lib/api'
import { openFeedbackFile } from '@/lib/feedbackFile'
import { toast } from 'sonner'

type Row = {
  visitId: string
  day: string
  schoolName: string
  schoolCode: string
  trainerName: string
  activityType: string
  product: string
  checkInAt?: string
  feedbackAt?: string | null
  durationMinutes?: number | null
  status: 'Training Completed' | 'Incomplete' | 'In progress' | string
  hasFeedback: boolean
}

const time = (v?: string | null) => (v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—')
const tone = (s: string) =>
  s === 'Training Completed' ? 'bg-emerald-100 text-emerald-800' : s === 'Incomplete' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'

/** V1.2 §8.4: the BDE sees each trainer visit at their schools and its day status. */
export default function SchoolTrainingsPage() {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')

  useEffect(() => {
    apiRequest<Row[]>('/training-feedback/school-trainings')
      .then(setRows)
      .catch((e: any) => toast.error(e?.message || 'Failed to load trainings'))
      .finally(() => setLoading(false))
  }, [])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return rows
    return rows.filter((r) => [r.schoolName, r.schoolCode, r.trainerName, r.product].some((v) => String(v || '').toLowerCase().includes(t)))
  }, [rows, q])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">School Trainings</h1>
        <p className="text-sm text-neutral-500">Trainer visits at your schools. Training Completed once the trainer submits the day&apos;s feedback form.</p>
      </div>
      <Input placeholder="Search school, code, trainer or product" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-md" />
      <Card className="p-4 md:p-6 overflow-x-auto">
        {loading ? (
          <div className="text-sm text-neutral-500">Loading…</div>
        ) : shown.length === 0 ? (
          <div className="text-sm text-neutral-500">No trainer visits at your schools yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">School</th>
                <th className="py-2 pr-3">Trainer</th>
                <th className="py-2 pr-3">Activity</th>
                <th className="py-2 pr-3">Check-in → Feedback</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Feedback form</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.visitId} className="border-t">
                  <td className="py-2 pr-3 whitespace-nowrap">{r.day}</td>
                  <td className="py-2 pr-3">
                    {r.schoolName}
                    <div className="text-xs text-neutral-500">{r.schoolCode}</div>
                  </td>
                  <td className="py-2 pr-3">{r.trainerName || '—'}</td>
                  <td className="py-2 pr-3">{[r.activityType, r.product].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {time(r.checkInAt)} → {time(r.feedbackAt)}
                    {r.durationMinutes != null && r.feedbackAt ? <div className="text-xs text-neutral-500">{r.durationMinutes} min</div> : null}
                  </td>
                  <td className="py-2 pr-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${tone(r.status)}`}>{r.status}</span>
                  </td>
                  <td className="py-2">
                    {r.hasFeedback ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openFeedbackFile({ kind: 'visit', id: r.visitId }).catch((e) => toast.error(e?.message || 'Could not open'))}
                      >
                        View PDF
                      </Button>
                    ) : (
                      '—'
                    )}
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
