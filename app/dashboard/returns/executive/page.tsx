'use client'

/** V1.2 §9.2 — BDE stock returns: built from a completed DC (Sent Qty from the DC), Return Qty + LR, Submit. */
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { PlusCircle } from 'lucide-react'
import StockReturnFromCompletedDcDialog from '@/components/warehouse/StockReturnFromCompletedDcDialog'
import { ReturnsTable, sentOf, type ReturnDoc, type ReturnLine } from '@/components/returns/ReturnsTable'

const sum = (r: ReturnDoc, f: (l: ReturnLine) => number) => (r.products || []).reduce((s, l) => s + f(l), 0)

export default function ExecutiveStockReturnsPage() {
  const [formOpen, setFormOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [viewDoc, setViewDoc] = useState<ReturnDoc | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900">Stock Returns</h1>
          <p className="text-sm text-neutral-600 mt-1">Pick a completed DC, enter the Return Qty and LR number, then Submit.</p>
        </div>
        <Button
          onClick={() => {
            setEditId(null)
            setFormOpen(true)
          }}
        >
          <PlusCircle className="w-4 h-4 mr-2" />
          Add Return
        </Button>
      </div>

      <ReturnsTable
        endpoint="/stock-returns/executive/mine"
        reloadKey={reloadKey}
        columns={[
          { header: 'Sent Qty', className: 'text-right', cell: (r) => sum(r, sentOf) },
          { header: 'Return Qty', className: 'text-right', cell: (r) => sum(r, (l) => Number(l.returnQty || 0)) },
          { header: 'Billable Qty', className: 'text-right', cell: (r) => sum(r, (l) => sentOf(l) - Number(l.returnQty || 0)) },
        ]}
        actions={(r) =>
          r.status === 'Draft' || r.status === 'Sent Back' ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditId(r._id)
                setFormOpen(true)
              }}
            >
              {r.status === 'Sent Back' ? 'Fix & Resubmit' : 'Edit'}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setViewDoc(r)}>
              View
            </Button>
          )
        }
      />

      {viewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setViewDoc(null)}>
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{viewDoc.customerName}</h2>
              <Button size="sm" variant="outline" onClick={() => setViewDoc(null)}>
                Close
              </Button>
            </div>
            <p className="mb-3 text-sm text-neutral-600">
              LR No: {viewDoc.lrNumber || '-'} | {viewDoc.statusLabel || viewDoc.status}
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-neutral-600">
                  <th className="py-2 px-2">Book</th>
                  <th className="py-2 px-2 text-right">Sent Qty</th>
                  <th className="py-2 px-2 text-right">Return Qty</th>
                  <th className="py-2 px-2 text-right">Billable Qty</th>
                </tr>
              </thead>
              <tbody>
                {(viewDoc.products || []).map((l) => (
                  <tr key={l._id} className="border-b">
                    <td className="py-2 px-2">
                      {l.product} {[l.class, l.level].filter(Boolean).join(' / ')}
                    </td>
                    <td className="py-2 px-2 text-right">{sentOf(l)}</td>
                    <td className="py-2 px-2 text-right">{l.returnQty ?? 0}</td>
                    <td className="py-2 px-2 text-right">{sentOf(l) - Number(l.returnQty || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <StockReturnFromCompletedDcDialog
        open={formOpen}
        returnId={editId}
        onOpenChange={(o) => {
          setFormOpen(o)
          if (!o) setEditId(null)
        }}
        onSuccess={() => setReloadKey((k) => k + 1)}
      />
    </div>
  )
}
