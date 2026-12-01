'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * No public sign-up (V1.2 security fix): logins are created by HR / Admin in Employees.
 * Old links to /auth/register go to the login page.
 */
export default function RegisterPage() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/auth/login')
  }, [router])
  return (
    <div className="min-h-screen flex items-center justify-center bg-black text-neutral-300 text-sm p-6 text-center">
      Accounts are created by HR or Admin. Redirecting to sign in…
    </div>
  )
}
