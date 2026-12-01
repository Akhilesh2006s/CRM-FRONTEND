'use client'

/**
 * V1.2 §9.3 — blind warehouse receipt list (Warehouse Manager and Warehouse Executive share this view).
 * The BDE Return Qty is never sent by the server; the warehouse records the physically received qty.
 */
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ReturnsTable, sentOf } from './ReturnsTable'
import { WarehouseReceiptDialog } from './WarehouseReceiptDialog'

export function WarehouseReturnsPage({ title, base }: { title: string; base: 'warehouse-manager' | 'warehouse-executive' }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-900">{title}</h1>
        <p className="text-sm text-neutral-600 mt-1">Count the returned books that physically arrived and record the received quantity.</p>
      </div>
      <ReturnsTable
        endpoint={`/stock-returns/${base}/list`}
        defaultStatus="Submitted"
        reloadKey={reloadKey}
        columns={[
          { header: 'BDE', cell: (r) => r.executiveName || '-' },
          { header: 'Sent Qty', className: 'text-right', cell: (r) => (r.products || []).reduce((s, l) => s + sentOf(l), 0) },
          {
            header: 'Received Qty',
            className: 'text-right',
            cell: (r) => (r.status === 'Submitted' ? '-' : (r.products || []).reduce((s, l) => s + Number(l.receivedQty || 0), 0)),
          },
        ]}
        actions={(r) => (
          <Button size="sm" variant={r.status === 'Submitted' ? 'default' : 'outline'} onClick={() => setOpenId(r._id)}>
            {r.status === 'Submitted' ? 'Record Receipt' : 'View'}
          </Button>
        )}
      />
      <WarehouseReceiptDialog returnId={openId} base={base} onClose={() => setOpenId(null)} onDone={() => setReloadKey((k) => k + 1)} />
    </div>
  )
}
