'use client'

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { readSessionUser, refreshSessionPermissions } from '@/lib/auth'
import {
  AuthUserWithPermissions,
  hasPermission as checkPermission,
  hasAnyPermission as checkAny,
  isSuperAdmin as checkSuperAdmin,
  isRbacActive,
  hasNoModuleAccess,
} from '@/lib/permissions'

type PermissionsContextValue = {
  user: AuthUserWithPermissions | null
  permissions: string[]
  isSuperAdmin: boolean
  rbacActive: boolean
  permissionsReady: boolean
  noModuleAccess: boolean
  hasPermission: (key: string) => boolean
  hasAnyPermission: (keys: string[]) => boolean
  refreshPermissions: () => Promise<void>
}

const PermissionsContext = createContext<PermissionsContextValue | null>(null)

export function PermissionsProvider({ children }: { children: React.ReactNode }) {
  // Never read localStorage in useState initializer — SSR and first client paint must match.
  const [user, setUser] = useState<AuthUserWithPermissions | null>(null)
  const [permissionsReady, setPermissionsReady] = useState(false)
  const request = useRef<AbortController | null>(null)

  const refreshPermissions = useCallback(async () => {
    request.current?.abort()
    const token = localStorage.getItem('authToken')
    if (!token) {
      setUser(null)
      setPermissionsReady(true)
      return
    }

    const controller = new AbortController()
    request.current = controller
    const refreshed = await refreshSessionPermissions(token, controller.signal)
    if (refreshed === undefined || controller.signal.aborted || localStorage.getItem('authToken') !== token) return
    setUser(refreshed)
    setPermissionsReady(true)
  }, [])

  useEffect(() => {
    setUser(readSessionUser(localStorage.getItem('authToken')))
    refreshPermissions().catch(() => setPermissionsReady(true))
    return () => request.current?.abort()
  }, [refreshPermissions])

  const value = useMemo<PermissionsContextValue>(() => {
    const permissions = user?.permissions || []
    const superAdmin = checkSuperAdmin(user)
    const rbacActive = isRbacActive(user)
    return {
      user,
      permissions,
      isSuperAdmin: superAdmin,
      rbacActive,
      permissionsReady,
      noModuleAccess: hasNoModuleAccess(user),
      hasPermission: (key: string) => checkPermission(user, key),
      hasAnyPermission: (keys: string[]) => checkAny(user, keys),
      refreshPermissions,
    }
  }, [user, permissionsReady, refreshPermissions])

  return (
    <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>
  )
}

export function usePermissions() {
  const ctx = useContext(PermissionsContext)
  if (!ctx) {
    throw new Error('usePermissions must be used within PermissionsProvider')
  }
  return ctx
}

export function usePermission(key: string): boolean {
  const { hasPermission } = usePermissions()
  return hasPermission(key)
}
