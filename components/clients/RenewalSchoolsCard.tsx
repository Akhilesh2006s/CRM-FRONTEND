'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { apiRequest } from '@/lib/api'

/** Renewal lists (same tags as backend utils/schoolStatus.js and the app). */
export const RENEWAL_LISTS = [
  { tag: 'PO Dropped', label: 'PO Dropped' },
  { tag: 'DC Dropped', label: 'DC Dropped' },
  { tag: 'Ever Client', label: 'Ever Clients (Droppers)' },
  { tag: 'Client for Renewal', label: 'Clients for Renewal' },
] as const
type RenewalTag = (typeof RENEWAL_LISTS)[number]['tag']

export type RenewalSchoolRow = {
  _id: string
  renewalOrderId?: string
  school_name?: string
  school_code?: string
  contact_person?: string
  contact_mobile?: string
  zone?: string
  area?: string
  city?: string
  year?: string
  statusTag: string
}

/**
 * Clients → Renewal: the BDE's PO Dropped, DC Dropped, Ever Clients (droppers) and Clients for Renewal.
 * "Renew" opens the renewal lead form below for that school (products bought before: Renewed / Not
 * Renewed; other products: Hot / Warm, product-wise).
 */
export function RenewalSchoolsCard({ onRenew, refreshKey = 0 }: { onRenew: (row: RenewalSchoolRow) => void; refreshKey?: number }) {
  const [rows, setRows] = useState<RenewalSchoolRow[]>([])
  const [loading, setLoading] = useState(true)
  const [tag, setTag] = useState<RenewalTag>('Client for Renewal')
  const [search, setSearch] = useState('')

  useEffect(() => {
    setLoading(true)
    apiRequest<RenewalSchoolRow[]>('/dc-orders/my-schools')
      .then((res) => setRows(Array.isArray(res) ? res : []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false))
  }, [refreshKey])

  const q = search.trim().toLowerCase()
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.statusTag === tag &&
          (!q || [r.school_name, r.school_code, r.area, r.city, r.contact_person].some((v) => String(v || '').toLowerCase().includes(q)))
      ),
    [rows, tag, q]
  )
  const count = (t: RenewalTag) => rows.filter((r) => r.statusTag === t).length

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-neutral-900">Schools for renewal</h2>
        <p className="text-sm text-neutral-600">Pick a list, then Renew to open the lead page for that school.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {RENEWAL_LISTS.map((l) => (
          <button
            key={l.tag}
            type="button"
            onClick={() => setTag(l.tag)}
            className={`rounded-full border px-3 py-1 text-sm ${tag === l.tag ? 'border-emerald-600 bg-emerald-600 text-white' : 'bg-white text-neutral-700'}`}
          >
            {l.label} ({count(l.tag)})
          </button>
        ))}
        <Input className="ml-auto max-w-xs" placeholder="Search school, code, area…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {loading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-neutral-500">No schools in this list.</p>
      ) : (
        <div className="max-h-96 overflow-y-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-neutral-50">
              <tr className="text-left text-neutral-600">
                <th className="px-3 py-2">School</th>
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Area</th>
                <th className="px-3 py-2">Year</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r._id} className="border-t">
                  <td className="px-3 py-2 font-medium text-neutral-900">{r.school_name || '—'}</td>
                  <td className="px-3 py-2">{r.school_code || '—'}</td>
                  <td className="px-3 py-2">{[r.area, r.city].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-3 py-2">{r.year || '—'}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" onClick={() => onRenew(r)}>
                      Renew
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
