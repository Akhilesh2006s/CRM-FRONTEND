'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiRequest } from '@/lib/api'
import { getCurrentUser } from '@/lib/auth'
import { formatEmployeeCode } from '@/lib/employeeCode'
import { toast } from 'sonner'

type Bde = { _id: string; name: string; empCode?: string; zone?: string; role?: string; isActive?: boolean }

/**
 * V1.2 §8.1 Assigned BDEs: the trainer sees the client schools of these BDEs.
 * Admin / Super Admin assign them; others see the list read-only.
 */
export default function AssignedBdesCard({ trainerId }: { trainerId: string }) {
  const user = getCurrentUser() as any
  const canEdit = user?.role === 'Admin' || user?.role === 'Super Admin' || user?.isSuperAdmin === true
  const [options, setOptions] = useState<Bde[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [assigned, setAssigned] = useState<Bde[]>([])
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!trainerId) return
    Promise.all([
      apiRequest<{ bdes: Bde[] }>(`/trainers/${trainerId}/bdes`),
      canEdit ? apiRequest<Bde[]>('/trainers/bde-options').catch(() => []) : Promise.resolve([] as Bde[]),
    ])
      .then(([mine, all]) => {
        setAssigned(mine.bdes || [])
        setSelected((mine.bdes || []).map((b) => b._id))
        setOptions(all || [])
      })
      .catch((e: any) => toast.error(e?.message || 'Failed to load assigned BDEs'))
      .finally(() => setLoading(false))
  }, [trainerId, canEdit])

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    const list = t ? options.filter((b) => [b.name, b.empCode, b.zone].some((v) => String(v || '').toLowerCase().includes(t))) : options
    return [...list].sort((a, b) => Number(selected.includes(b._id)) - Number(selected.includes(a._id)))
  }, [options, q, selected])

  const save = async () => {
    setSaving(true)
    try {
      const res = await apiRequest<{ bdes: Bde[] }>(`/trainers/${trainerId}/bdes`, { method: 'PUT', body: JSON.stringify({ bdeIds: selected }) })
      setAssigned(res.bdes || [])
      toast.success('Assigned BDEs saved')
    } catch (e: any) {
      toast.error(e?.message || 'Could not save assigned BDEs')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-4 md:p-6 space-y-3">
      <div>
        <div className="text-lg font-semibold">Assigned BDEs</div>
        <p className="text-sm text-neutral-500">The trainer sees the client schools of these BDEs.</p>
      </div>
      {loading ? (
        <div className="text-sm text-neutral-500">Loading…</div>
      ) : !canEdit ? (
        <div className="text-sm">{assigned.map((b) => b.name).join(', ') || 'No BDEs assigned.'}</div>
      ) : (
        <>
          <Input placeholder="Search BDE by name, code or zone" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-72 overflow-y-auto rounded border divide-y">
            {shown.map((b) => (
              <label key={b._id} className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.includes(b._id)}
                  onChange={(e) => setSelected((cur) => (e.target.checked ? [...cur, b._id] : cur.filter((id) => id !== b._id)))}
                />
                <span className="font-medium">{b.name}</span>
                <span className="text-neutral-500">{[b.empCode ? formatEmployeeCode(b.empCode) : '', b.zone].filter(Boolean).join(' · ')}</span>
              </label>
            ))}
            {shown.length === 0 ? <div className="px-3 py-2 text-sm text-neutral-500">No BDEs found.</div> : null}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-neutral-500">{selected.length} selected</span>
            <Button type="button" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Assigned BDEs'}</Button>
          </div>
        </>
      )}
    </Card>
  )
}
