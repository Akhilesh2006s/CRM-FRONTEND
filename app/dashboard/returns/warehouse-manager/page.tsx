'use client'

import { WarehouseReturnsPage } from '@/components/returns/WarehouseReturnsPage'

/** V1.2 §9.3 — Warehouse Manager: blind receipt (no BDE return qty), records physically received qty. */
export default function WarehouseManagerReturnsPage() {
  return <WarehouseReturnsPage title="Warehouse Manager Returns" base="warehouse-manager" />
}
