'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiRequest } from '@/lib/api'
import { toast } from 'sonner'

type Coordinator = { _id: string; name: string; empCode?: string; role: string; zones: string[] }
type HistoryRow = { at: string; zone: string; from: string; to: string; by: string; note: string }

/**
 * V1.2 §12.2 Move Zone: move a zone from Coordinator A to Coordinator B. The zone's BDEs and Zonal
 * Managers follow, BDE-to-trainer links stay with the BDEs, and past records are not changed.
 */
export default function MoveZonePage() {
  const [coordinators, setCoordinators] = useState<Coordinator[]>([])
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [fromId, setFromId] = useState('')
  const [zone, setZone] = useState('')
  const [toId, setToId] = useState('')
  const [note, setNote] = useState('')
  const [moving, setMoving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [overview, hist] = await Promise.all([
        apiRequest<{ coordinators: Coordinator[] }>('/coordinator-zones/overview'),
        apiRequest<HistoryRow[]>('/coordinator-zones/history').catch(() => []),
      ])
      setCoordinators(overview.coordinators || [])
      setHistory(hist || [])
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load Coordinators')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const from = useMemo(() => coordinators.find((c) => c._id === fromId), [coordinators, fromId])

  const move = async () => {
    if (!fromId || !zone || !toId) {
      toast.error('Choose the zone, the Coordinator it moves from and the one it moves to.')
      return
    }
    const to = coordinators.find((c) => c._id === toId)
    if (!window.confirm(`Move zone ${zone} from ${from?.name} to ${to?.name}? Its BDEs and Zonal Managers move too. Past records are not changed.`)) return
    setMoving(true)
    try {
      const res = await apiRequest<{ message: string }>('/coordinator-zones/move', {
        method: 'POST',
        body: JSON.stringify({ zone, fromCoordinatorId: fromId, toCoordinatorId: toId, note }),
      })
      toast.success(res.message || 'Zone moved')
      setZone('')
      setNote('')
      load()
    } catch (e: any) {
      toast.error(e?.message || 'Could not move the zone')
    } finally {
      setMoving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">Move Zone</h1>
        <p className="text-sm text-neutral-500">
          Move a zone from one Coordinator to another. The zone&apos;s BDEs and Zonal Managers are reassigned with it; BDE-to-trainer links stay with the BDEs. Past activity, payments, attendance, DC and return records are not changed.
        </p>
      </div>
      <Card className="p-4 md:p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label>From Coordinator</Label>
            <select className="w-full h-10 rounded-md border px-2 text-sm" value={fromId} onChange={(e) => { setFromId(e.target.value); setZone('') }}>
              <option value="">Choose…</option>
              {coordinators.map((c) => (
                <option key={c._id} value={c._id}>{c.name} ({c.role})</option>
              ))}
            </select>
          </div>
          <div>
            <Label>Zone</Label>
            <select className="w-full h-10 rounded-md border px-2 text-sm" value={zone} onChange={(e) => setZone(e.target.value)} disabled={!from}>
              <option value="">Choose…</option>
              {(from?.zones || []).map((z) => (
                <option key={z} value={z}>{z}</option>
              ))}
            </select>
          </div>
          <div>
            <Label>To Coordinator</Label>
            <select className="w-full h-10 rounded-md border px-2 text-sm" value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">Choose…</option>
              {coordinators.filter((c) => c._id !== fromId).map((c) => (
                <option key={c._id} value={c._id}>{c.name} ({c.role})</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <Label>Note (optional)</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason for the move" />
        </div>
        <Button onClick={move} disabled={moving || loading}>{moving ? 'Moving…' : 'Move Zone'}</Button>
      </Card>
      <Card className="p-4 md:p-6 overflow-x-auto">
        <div className="font-medium mb-3">Coordinators and their zones</div>
        {loading ? (
          <div className="text-sm text-neutral-500">Loading…</div>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {coordinators.map((c) => (
                <tr key={c._id} className="border-t">
                  <td className="py-2 pr-3">{c.name}<div className="text-xs text-neutral-500">{c.role}</div></td>
                  <td className="py-2">{c.zones.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card className="p-4 md:p-6 overflow-x-auto">
        <div className="font-medium mb-3">Zone moves</div>
        {history.length === 0 ? (
          <div className="text-sm text-neutral-500">No zone moves yet.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-neutral-500">
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Zone</th>
                <th className="py-2 pr-3">From → To</th>
                <th className="py-2 pr-3">By</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h, i) => (
                <tr key={`${h.at}-${i}`} className="border-t">
                  <td className="py-2 pr-3 whitespace-nowrap">{new Date(h.at).toLocaleString('en-IN')}</td>
                  <td className="py-2 pr-3">{h.zone}</td>
                  <td className="py-2 pr-3">{h.from} → {h.to}</td>
                  <td className="py-2 pr-3">{h.by}</td>
                  <td className="py-2">{h.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
