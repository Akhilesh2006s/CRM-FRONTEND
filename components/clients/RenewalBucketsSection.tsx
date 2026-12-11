'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { apiRequest } from '@/lib/api'
import { toast } from 'sonner'

export type RenewalBucketRow = {
  _id: string
  school_name?: string
  school_code?: string
  contact_person?: string
  contact_mobile?: string
  zone?: string
  city?: string
  location?: string
  assignedName?: string
  statusTag?: string
  hasOpenRenewalLead?: boolean
  isDropper?: boolean
  contract_end?: string
}

type Buckets = {
  poDropped: RenewalBucketRow[]
  dcDropped: RenewalBucketRow[]
  everDroppers: RenewalBucketRow[]
  clientsForRenewal: RenewalBucketRow[]
}

type BucketKey = keyof Buckets

const SECTIONS: { key: BucketKey; title: string; hint: string; chip: string }[] = [
  {
    key: 'poDropped',
    title: 'PO Dropped',
    hint: 'PO uploaded this year; DC not completed yet.',
    chip: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    key: 'dcDropped',
    title: 'DC Dropped',
    hint: 'DC completed this year (first-year clients).',
    chip: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  {
    key: 'everDroppers',
    title: 'Ever Clients (Droppers)',
    hint: 'Past clients with at least one product marked Not Renewed.',
    chip: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  {
    key: 'clientsForRenewal',
    title: 'Clients for Renewal',
    hint: 'Earlier-year clients with no PO yet this year.',
    chip: 'bg-sky-100 text-sky-900 border-sky-300',
  },
]

/**
 * Clients → Renewal: four school status lists. Selecting a school starts/opens a renewal lead
 * and hands the lead id to the parent so the existing Lead (follow-up) page can open.
 */
export function RenewalBucketsSection({
  refreshKey = 0,
  onSelectSchool,
}: {
  refreshKey?: number
  onSelectSchool: (schoolId: string, leadId: string) => void
}) {
  const [buckets, setBuckets] = useState<Buckets>({
    poDropped: [],
    dcDropped: [],
    everDroppers: [],
    clientsForRenewal: [],
  })
  const [active, setActive] = useState<BucketKey>('clientsForRenewal')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [startingId, setStartingId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest<{ data: Buckets; counts?: Record<string, number> }>(
        '/dc-orders/renewal-buckets'
      )
      setBuckets(
        res?.data || {
          poDropped: [],
          dcDropped: [],
          everDroppers: [],
          clientsForRenewal: [],
        }
      )
    } catch (e: any) {
      setError(e?.message || 'Could not load renewal schools.')
      setBuckets({ poDropped: [], dcDropped: [], everDroppers: [], clientsForRenewal: [] })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  const startRenewal = async (row: RenewalBucketRow) => {
    setStartingId(row._id)
    try {
      const res = await apiRequest<{ lead: { _id: string }; created?: boolean }>('/leads/renewal/start', {
        method: 'POST',
        body: JSON.stringify({ school_id: row._id }),
      })
      const leadId = String(res?.lead?._id || '')
      if (!leadId) throw new Error('Renewal lead was not created.')
      toast.success(res?.created ? 'Renewal lead opened on Lead page.' : 'Opening existing renewal lead.')
      onSelectSchool(row._id, leadId)
    } catch (e: any) {
      toast.error(e?.message || 'Could not start renewal for this school.')
    } finally {
      setStartingId('')
    }
  }

  const activeSection = SECTIONS.find((s) => s.key === active)!
  const rows = buckets[active] || []

  return (
    <Card className="p-4 border border-neutral-200 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-neutral-900">Renewal section — statuses</h2>
        <p className="text-xs text-neutral-600">
          PO Dropped · DC Dropped · Ever Clients (Droppers) · Clients for Renewal. Select a school to open the Lead page.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SECTIONS.map((section) => {
          const count = (buckets[section.key] || []).length
          const selected = active === section.key
          return (
            <button
              key={section.key}
              type="button"
              onClick={() => setActive(section.key)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${section.chip} ${
                selected ? 'ring-2 ring-blue-600 ring-offset-1' : 'opacity-90 hover:opacity-100'
              }`}
            >
              {section.title}
              <span className="ml-2 rounded-full bg-white/80 px-1.5 py-0.5 text-xs">{count}</span>
            </button>
          )
        })}
      </div>

      <p className="text-xs text-neutral-600">{activeSection.hint}</p>

      {loading ? (
        <p className="text-sm text-neutral-500 py-6 text-center">Loading renewal schools…</p>
      ) : error ? (
        <div className="text-sm text-red-600 py-4 text-center space-x-2">
          <span>{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={load}>
            Retry
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-neutral-500 py-6 text-center">No schools in this status for your login.</p>
      ) : (
        <div className="max-h-96 overflow-y-auto divide-y rounded-md border bg-white">
          {rows.map((row) => (
            <div key={row._id} className="flex items-center gap-2 px-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-neutral-900 truncate">{row.school_name || '—'}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${activeSection.chip}`}>
                    {row.statusTag || activeSection.title}
                  </span>
                </div>
                <div className="text-xs text-neutral-600 truncate">
                  {row.school_code || '—'} · {row.zone || row.city || '—'}
                  {row.hasOpenRenewalLead ? ' · open lead' : ''}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={startingId === row._id}
                onClick={() => void startRenewal(row)}
              >
                {startingId === row._id ? 'Opening…' : 'Renew'}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
