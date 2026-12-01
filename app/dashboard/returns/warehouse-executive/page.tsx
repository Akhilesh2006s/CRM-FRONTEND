'use client'

import { WarehouseReturnsPage } from '@/components/returns/WarehouseReturnsPage'

/** V1.2 §9.3 — Warehouse Executive: same blind receipt view as the Warehouse Manager. */
export default function WarehouseExecutiveReturnsPage() {
  return <WarehouseReturnsPage title="Warehouse Executive Returns" base="warehouse-executive" />
}
