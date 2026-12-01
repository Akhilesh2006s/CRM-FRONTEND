'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { apiRequest } from '@/lib/api'
import { toast } from 'sonner'

type ZoneRow = { zone: string; bdeCount: number; zonalManagers: { _id: string; name: string }[] }

/** V1.2 §12.1: a Coordinator sees the zones Admin assigned to them. */
export default function MyZonesPage() {
  const [zones, setZones] = useState<ZoneRow[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    apiRequest<{ zones: ZoneRow[] }>('/coordinator-zones/mine')
      .then((d) => setZones(d.zones || []))
      .catch((e: any) => toast.error(e?.message || 'Failed to load zones'))
      .finally(() => setLoading(false))
  }, [])
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">My Zones</h1>
        <p className="text-sm text-neutral-500">Zones assigned to you by Admin.</p>
      </div>
      {loading ? (
        <div className="text-sm text-neutral-500">Loading…</div>
      ) : zones.length === 0 ? (
        <Card className="p-4 text-sm text-neutral-500">No zones are assigned to you yet. Ask Admin to assign your zones.</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {zones.map((z) => (
            <Card key={z.zone} className="p-4">
              <div className="text-lg font-semibold">{z.zone}</div>
              <div className="mt-1 text-sm text-neutral-600">BDEs: {z.bdeCount}</div>
              <div className="text-sm text-neutral-600">Zonal Manager: {z.zonalManagers.map((m) => m.name).join(', ') || '—'}</div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
