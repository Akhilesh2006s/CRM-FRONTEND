'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { apiRequest } from '@/lib/api'
import { openFeedbackFile, type FeedbackRef } from '@/lib/feedbackFile'
import { toast } from 'sonner'

/**
 * Product Manager dashboard (V1.2 §11, §11.2): DC-completed schools for the assigned products, with
 * school details, books sent, payments, trainers, trainer schedule and feedback PDFs. No BDE
 * information is sent by the server or shown here; the PM cannot edit schools or assign trainers.
 */
type Product = { _id: string; name: string; levels?: string[] }
type Payment = { id: string; date: string | null; amount: number; status: string; method: string; financialYear: string }
type School = {
  schoolName: string
  schoolCode: string
  zone: string
  cluster: string
  zonalManager: string
  city: string
  address: string
  contactPerson: string
  contactMobile: string
  remarks: string
  products: Array<{ name: string; relationship: string }>
  booksSent: Array<{ product: string; class: string; quantity: number; date: string | null }>
  totalBooksSent: number
  deliveryDate: string | null
  payment: { approvedAmount: number; pendingAmount: number; count: number; lastPaymentDate: string | null; payments: Payment[] }
  trainers: string[]
  feedbackForms: Array<FeedbackRef & { day: string; trainerName: string }>
  lastTrainingDay: string | null
}
type Delivery = {
  id: string
  schoolName: string
  schoolCode: string
  zone: string
  products: string[]
  dcStatus: string
  deliveryDate: string | null
  quantity: number
}
type Visit = {
  id: string
  day: string
  schoolName: string
  schoolCode: string
  trainerName: string
  activityType: string
  product: string
  term: string
  remarks: string
  checkInAt: string
  feedbackAt: string | null
  durationMinutes: number | null
  status: string
  feedback: FeedbackRef | null
}
type Session = {
  id: string
  kind: string
  schoolName: string
  product: string
  date: string
  term: string
  level: string
  status: string
  feedback: FeedbackRef | null
  trainerName: string
}
type Trainer = {
  _id: string
  name: string
  products: string[]
  schools: number
  scheduled: number
  completed: number
  incomplete?: number
  feedbackOnFile: number
  completionRate: number
}
type Dashboard = {
  manager: { _id: string; name: string; email: string }
  products: Product[]
  schools: School[]
  deliveries: Delivery[]
  schedule: Visit[]
  trainings: Session[]
  services: Session[]
  trainers: Trainer[]
}

const TABS = ['Schools', 'Books Sent', 'Trainer Schedule', 'Trainers', 'Older Trainings'] as const

function formatDate(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
const money = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`
const time = (v?: string | null) => (v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—')

function FeedbackButton({ refValue, label = 'PDF' }: { refValue: FeedbackRef | null; label?: string }) {
  if (!refValue) return <span>—</span>
  return (
    <button
      type="button"
      className="text-blue-600 underline"
      onClick={() => openFeedbackFile(refValue, { productManager: true }).catch((e: any) => toast.error(e?.message || 'Could not open the feedback form'))}
    >
      {label}
    </button>
  )
}

export default function ProductManagerDashboard({ managerId }: { managerId: string }) {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Schools')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    apiRequest<Dashboard>(`/product-manager/${managerId}/dashboard`)
      .then((payload) => {
        if (!cancelled) setData(payload)
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'Failed to load assigned products')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [managerId])

  const needle = query.trim().toLowerCase()
  const schools = useMemo(() => {
    const rows = data?.schools || []
    if (!needle) return rows
    return rows.filter((row) =>
      [row.schoolName, row.schoolCode, row.zone, row.cluster, row.city, row.contactPerson, ...row.trainers, ...row.products.map((item) => item.name)]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    )
  }, [data, needle])

  if (loading) return <div className="p-6 text-neutral-500">Loading assigned products…</div>
  if (error) return <div className="p-6 text-red-600">{error}</div>
  if (!data) return null

  const books = data.schools.reduce((sum, s) => sum + (s.totalBooksSent || 0), 0)
  const collected = data.schools.reduce((sum, s) => sum + (s.payment?.approvedAmount || 0), 0)

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-900">{data.manager.name}</h1>
        <p className="text-sm text-neutral-500">
          DC-completed schools, books sent, payments, trainers and feedback forms for your assigned products.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {data.products.map((product) => (
            <span key={product._id} className="rounded-full bg-neutral-100 px-3 py-1 text-xs">{product.name}</span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['DC-completed schools', data.schools.length],
          ['Books sent', books],
          ['Payments received', money(collected)],
          ['Trainers', data.trainers.length],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-4">
            <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
            <div className="mt-1 text-2xl font-semibold">{value}</div>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={`rounded-full px-3 py-1.5 text-sm ${tab === item ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'}`}
          >
            {item}
          </button>
        ))}
      </div>

      {tab === 'Schools' ? (
        <Card className="overflow-x-auto p-4">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search school, code, zone, city, contact, trainer or product"
            className="mb-3 w-full rounded-md border px-3 py-2 text-sm"
          />
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr>
                <th className="py-2 pr-3">School</th>
                <th className="py-2 pr-3">Zone</th>
                <th className="py-2 pr-3">Contact</th>
                <th className="py-2 pr-3">Products</th>
                <th className="py-2 pr-3">Books sent</th>
                <th className="py-2 pr-3">Payments</th>
                <th className="py-2 pr-3">Trainers</th>
                <th className="py-2">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {schools.map((row) => {
                const key = row.schoolCode || row.schoolName
                return (
                  <Fragment key={key}>
                    <tr className="border-t border-neutral-100 align-top cursor-pointer" onClick={() => setOpen(open === key ? null : key)}>
                      <td className="py-2 pr-3">
                        <div className="font-medium">{row.schoolName}</div>
                        <div className="text-xs text-neutral-500">{row.schoolCode || 'No code'}{row.city ? ` · ${row.city}` : ''}</div>
                      </td>
                      <td className="py-2 pr-3">
                        {row.zone || '—'}
                        {row.zonalManager ? <div className="text-xs text-neutral-500">ZM: {row.zonalManager}</div> : null}
                      </td>
                      <td className="py-2 pr-3">
                        {row.contactPerson || '—'}
                        <div className="text-xs text-neutral-500">{row.contactMobile}</div>
                      </td>
                      <td className="py-2 pr-3">{row.products.map((p) => p.name).join(', ')}</td>
                      <td className="py-2 pr-3">{row.totalBooksSent}<div className="text-xs text-neutral-500">{formatDate(row.deliveryDate)}</div></td>
                      <td className="py-2 pr-3">
                        {money(row.payment?.approvedAmount || 0)}
                        {row.payment?.pendingAmount ? <div className="text-xs text-amber-700">Pending {money(row.payment.pendingAmount)}</div> : null}
                      </td>
                      <td className="py-2 pr-3">{row.trainers.join(', ') || '—'}</td>
                      <td className="py-2">{row.feedbackForms.length ? `${row.feedbackForms.length} form(s)` : '—'}</td>
                    </tr>
                    {open === key ? (
                      <tr className="bg-neutral-50">
                        <td colSpan={8} className="p-3 text-xs">
                          <div className="grid gap-3 md:grid-cols-3">
                            <div>
                              <div className="font-semibold">School</div>
                              <div>{row.address || '—'}</div>
                              <div>Remarks: {row.remarks || '—'}</div>
                            </div>
                            <div>
                              <div className="font-semibold">Books sent</div>
                              {row.booksSent.length ? row.booksSent.map((b, i) => (
                                <div key={i}>{b.product}{b.class ? ` · ${b.class}` : ''}: {b.quantity} ({formatDate(b.date)})</div>
                              )) : <div>—</div>}
                            </div>
                            <div>
                              <div className="font-semibold">Payments</div>
                              {row.payment?.payments?.length ? row.payment.payments.slice(0, 8).map((p) => (
                                <div key={p.id}>{formatDate(p.date)} · {money(p.amount)} · {p.status}{p.method ? ` · ${p.method}` : ''}</div>
                              )) : <div>—</div>}
                              <div className="font-semibold mt-2">Feedback forms</div>
                              {row.feedbackForms.length ? row.feedbackForms.map((f) => (
                                <div key={f.id}>{f.day} · {f.trainerName} · <FeedbackButton refValue={f} /></div>
                              )) : <div>—</div>}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                )
              })}
              {schools.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-neutral-500">No DC-completed schools for the assigned products.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      ) : null}

      {tab === 'Books Sent' ? (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr>
                <th className="py-2 pr-3">School</th>
                <th className="py-2 pr-3">Products</th>
                <th className="py-2 pr-3">Books</th>
                <th className="py-2 pr-3">DC</th>
                <th className="py-2">Delivered</th>
              </tr>
            </thead>
            <tbody>
              {data.deliveries.map((row) => (
                <tr key={row.id} className="border-t border-neutral-100">
                  <td className="py-2 pr-3">{row.schoolName}<div className="text-xs text-neutral-500">{row.schoolCode}</div></td>
                  <td className="py-2 pr-3">{row.products.join(', ')}</td>
                  <td className="py-2 pr-3">{row.quantity}</td>
                  <td className="py-2 pr-3">{row.dcStatus}</td>
                  <td className="py-2">{formatDate(row.deliveryDate)}</td>
                </tr>
              ))}
              {data.deliveries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-neutral-500">No books sent yet.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      ) : null}

      {tab === 'Trainer Schedule' ? (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Trainer</th>
                <th className="py-2 pr-3">School</th>
                <th className="py-2 pr-3">Activity</th>
                <th className="py-2 pr-3">Check-in → Feedback</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {data.schedule.map((row) => (
                <tr key={row.id} className="border-t border-neutral-100">
                  <td className="py-2 pr-3 whitespace-nowrap">{row.day}</td>
                  <td className="py-2 pr-3">{row.trainerName}</td>
                  <td className="py-2 pr-3">{row.schoolName}<div className="text-xs text-neutral-500">{row.schoolCode}</div></td>
                  <td className="py-2 pr-3">{[row.activityType, row.product, row.term].filter(Boolean).join(' · ') || '—'}{row.remarks ? <div className="text-xs text-neutral-500">{row.remarks}</div> : null}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{time(row.checkInAt)} → {time(row.feedbackAt)}{row.durationMinutes != null && row.feedbackAt ? ` (${row.durationMinutes} min)` : ''}</td>
                  <td className="py-2 pr-3">{row.status === 'Completed' ? 'Training Completed' : row.status}</td>
                  <td className="py-2"><FeedbackButton refValue={row.feedback} /></td>
                </tr>
              ))}
              {data.schedule.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-neutral-500">No trainer visits yet.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      ) : null}

      {tab === 'Trainers' ? (
        <Card className="overflow-x-auto p-4">
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr>
                <th className="py-2 pr-3">Trainer</th>
                <th className="py-2 pr-3">Products</th>
                <th className="py-2 pr-3">Schools</th>
                <th className="py-2 pr-3">Completed</th>
                <th className="py-2 pr-3">Incomplete</th>
                <th className="py-2 pr-3">Completion</th>
                <th className="py-2">Feedback forms</th>
              </tr>
            </thead>
            <tbody>
              {data.trainers.map((trainer) => (
                <tr key={trainer._id} className="border-t border-neutral-100">
                  <td className="py-2 pr-3 font-medium">{trainer.name}</td>
                  <td className="py-2 pr-3">{trainer.products.join(', ')}</td>
                  <td className="py-2 pr-3">{trainer.schools}</td>
                  <td className="py-2 pr-3">{trainer.completed}</td>
                  <td className="py-2 pr-3">{trainer.incomplete || 0}</td>
                  <td className="py-2 pr-3">{trainer.completionRate}%</td>
                  <td className="py-2">{trainer.feedbackOnFile}</td>
                </tr>
              ))}
              {data.trainers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-neutral-500">No trainers.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      ) : null}

      {tab === 'Older Trainings' ? (
        <Card className="overflow-x-auto p-4">
          <p className="mb-2 text-xs text-neutral-500">Earlier per-school Training / Service schedules (kept for reference).</p>
          <table className="w-full text-left text-sm">
            <thead className="text-neutral-500">
              <tr>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">School</th>
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Trainer</th>
                <th className="py-2">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {[...data.trainings, ...data.services].map((row) => (
                <tr key={`${row.kind}-${row.id}`} className="border-t border-neutral-100">
                  <td className="py-2 pr-3">{row.kind}</td>
                  <td className="py-2 pr-3">{row.schoolName}</td>
                  <td className="py-2 pr-3">{row.product}{row.level ? ` · ${row.level}` : ''}{row.term ? ` · ${row.term}` : ''}</td>
                  <td className="py-2 pr-3">{formatDate(row.date)}</td>
                  <td className="py-2 pr-3">{row.status}</td>
                  <td className="py-2 pr-3">{row.trainerName || '—'}</td>
                  <td className="py-2"><FeedbackButton refValue={row.feedback} /></td>
                </tr>
              ))}
              {data.trainings.length + data.services.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-neutral-500">No earlier schedules.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  )
}
