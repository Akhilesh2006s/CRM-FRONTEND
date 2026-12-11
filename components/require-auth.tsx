'use client'

import { Fragment, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { restoreSession, SESSION_INVALIDATED_EVENT } from '@/lib/auth'

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [readyToken, setReadyToken] = useState<string | null>(null)

  useEffect(() => {
    let revision = 0
    const validate = () => {
      const current = ++revision
      setReadyToken(null)
      void restoreSession().then((token) => {
        if (current !== revision) return
        const stored = localStorage.getItem('authToken')
        if (token && stored === token) setReadyToken(token)
        else if (stored) validate()
        else router.replace('/auth/login')
      })
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'authToken' || event.key === null) validate()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(SESSION_INVALIDATED_EVENT, validate)
    validate()
    return () => {
      revision += 1
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(SESSION_INVALIDATED_EVENT, validate)
    }
  }, [router])

  if (!readyToken) {
    return <div className="p-4 text-sm text-neutral-600">Checking authentication…</div>
  }

  return <Fragment key={readyToken}>{children}</Fragment>
}








