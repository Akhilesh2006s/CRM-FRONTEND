'use client'

import { useEffect, useState } from 'react'
import { isStagingSite } from '@/lib/api'

/** Small "TEST copy" badge so testers never confuse the staging CRM with the live one. */
export default function StagingBadge() {
  const [show, setShow] = useState(false)
  useEffect(() => setShow(isStagingSite()), [])
  if (!show) return null
  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-[100] rounded-full bg-amber-500 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-lg">
      Test copy · not live data
    </div>
  )
}
