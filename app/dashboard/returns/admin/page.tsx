'use client'

/**
 * V1.2 §9.4 — Admin / Super Admin returns reconciliation: BDE return qty and warehouse received qty side by
 * side, discrepancy recorded (no approval step), damaged qty entry; Complete adds usable stock and credits
 * the school once.
 */
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ReturnsTable, sentOf, type ReturnDoc } from '@/components/returns/ReturnsTable'
import { AdminReconcileDialog } from '@/components/returns/AdminReconcileDialog'

type QtyKey = 'returnQty' | 'receivedQty' | 'damagedQty' | 'usableQty'
const total = (r: ReturnDoc, k: QtyKey) => (r.products || []).reduce((s, l) => s + Number(l[k] || 0), 0)
const notReceived = (r: ReturnDoc) => r.status === 'Submitted' || r.status === 'Draft' || r.status === 'Sent Back'

export default function AdminReturnsReconciliationPage() {
  const [openId, setOpenId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-900">Returns Reconciliation</h1>
        <p className="text-sm text-neutral-600 mt-1">
          Record damaged quantity for received returns. Usable stock (received - damaged) is added to inventory; the school is billed for sent - BDE return.
        </p>
      </div>
      <ReturnsTable
        endpoint="/stock-returns/admin/list"
        defaultStatus="Received"
        reloadKey={reloadKey}
        columns={[
          { header: 'BDE', cell: (r) => r.executiveName || '-' },
          { header: 'Sent', className: 'text-right', cell: (r) => (r.products || []).reduce((s, l) => s + sentOf(l), 0) },
          { header: 'BDE Return', className: 'text-right', cell: (r) => total(r, 'returnQty') },
          { header: 'Received', className: 'text-right', cell: (r) => (notReceived(r) ? '-' : total(r, 'receivedQty')) },
          { header: 'Discrepancy', className: 'text-right', cell: (r) => (notReceived(r) ? '-' : total(r, 'returnQty') - total(r, 'receivedQty')) },
          { header: 'Damaged', className: 'text-right', cell: (r) => (r.status === 'Completed' ? total(r, 'damagedQty') : '-') },
          { header: 'Usable', className: 'text-right', cell: (r) => (r.status === 'Completed' ? total(r, 'usableQty') : '-') },
        ]}
        actions={(r) => (
          <Button
            size="sm"
            variant={r.status === 'Received' || r.status === 'Reconciling' ? 'default' : 'outline'}
            onClick={() => setOpenId(r._id)}
          >
            {r.status === 'Received' ? 'Record Damage' : r.status === 'Reconciling' ? 'Resume' : 'View'}
          </Button>
        )}
      />
      <AdminReconcileDialog returnId={openId} onClose={() => setOpenId(null)} onDone={() => setReloadKey((k) => k + 1)} />
    </div>
  )
}
