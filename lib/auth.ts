'use client'

import { apiRequest } from './api'
import { readAuthUser, type AuthUserWithPermissions } from './permissions'

export const SESSION_INVALIDATED_EVENT = 'crm:session-invalidated'

type AuthResponse = {
  _id: string
  name: string
  email: string
  role: string
  token: string
}

export async function login(mobile: string, password: string) {
  // Same-origin Next.js route. The channel secret stays on the server.
  const res = await fetch('/api/auth/web-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mobile: String(mobile || '').trim(),
      password: String(password || '').trim(),
    }),
    cache: 'no-store',
  })
  let data: AuthResponse & { message?: string; code?: string } = {} as AuthResponse
  try {
    data = await res.json()
  } catch {
    data = {} as AuthResponse
  }
  if (!res.ok) {
    const error = new Error(data.message || 'Login failed') as Error & { status?: number; code?: string }
    error.status = res.status
    error.code = data.code
    throw error
  }
  if (typeof window !== 'undefined') {
    localStorage.setItem('authToken', data.token)
    localStorage.setItem('authUser', JSON.stringify(data))
  }
  return data
}

export async function registerUser(payload: {
  name: string
  email: string
  password: string
  role?: string
  phone?: string
  department?: string
}) {
  return apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: payload.name,
      email: payload.email,
      password: payload.password,
    }),
  })
}

export function logout() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('authToken')
    localStorage.removeItem('authUser')
  }
}

export async function restoreSession(): Promise<string | null> {
  if (typeof window === 'undefined') return null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const token = localStorage.getItem('authToken')
    if (!token) return null

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 5000)
    try {
      await apiRequest('/auth/me', { signal: controller.signal })
    } catch (error) {
      if ((error as { status?: number } | null)?.status === 401 && localStorage.getItem('authToken') === token) {
        logout()
        return null
      }
      // A network failure or unavailable server leaves the cached session intact.
    } finally {
      clearTimeout(timeout)
    }
    if (localStorage.getItem('authToken') === token) return token
  }
  return null
}

export function readSessionUser(token: string | null): AuthUserWithPermissions | null {
  const cached = readAuthUser()
  return token && cached?.token === token ? cached : null
}

export async function refreshSessionPermissions(token: string, signal: AbortSignal) {
  const isCurrent = () => !signal.aborted && localStorage.getItem('authToken') === token
  try {
    const me = await apiRequest<AuthUserWithPermissions>('/auth/me', { signal })
    if (!isCurrent()) return undefined
    const user = { ...readSessionUser(token), ...me, token }
    localStorage.setItem('authUser', JSON.stringify(user))
    return user
  } catch (error) {
    if (!isCurrent()) return undefined
    if ((error as { status?: number } | null)?.status === 401) {
      logout()
      window.dispatchEvent(new Event(SESSION_INVALIDATED_EVENT))
      return undefined
    }
    return readSessionUser(token)
  }
}

export function getCurrentUser(): AuthResponse | null {
  if (typeof window === 'undefined') return null
  const raw = localStorage.getItem('authUser')
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthResponse
  } catch {
    return null
  }
}


