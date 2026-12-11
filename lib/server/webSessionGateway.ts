/**
 * Website login gateway. The browser calls the Next.js route; this server calls the API.
 *
 * Mandatory server configuration (never NEXT_PUBLIC, never next.config env, never a real .env commit):
 * - Vercel: CRM_WEB_CHANNEL_SECRET, 16 to 256 characters, no spaces or line breaks.
 * - Vercel: BACKEND_URL=https://api.vedutech.com (https origin, optional /api suffix only).
 * - Railway: the same CRM_WEB_CHANNEL_SECRET. The API rejects web scope without it.
 * Missing or malformed values return 503 and do not call the API.
 *
 * Deploy order: set the Railway secret, deploy this API, set both Vercel variables, deploy
 * the website. Website sign-in is unavailable until both Vercel variables exist. Native and
 * Expo keep calling the API directly.
 * The only safe rollback is the website. Do not start an older API. Older builds treat a
 * browser user-agent as a website login, issue unscoped tokens, and can log or return
 * password-reset codes.
 *
 * JWT_SECRET stays as it is until this gateway is live. Then rotate it on Railway only.
 * There is no second key, so every website, password and Firebase session must sign in
 * again. Device bindings are not cleared. Do not rotate during this change.
 * Employees with a non-zero binding revision already lose old unscoped website tokens.
 * Phone users sign in from the app and receive a native token.
 * Login throttling belongs on the Railway edge, keyed by its own connection. This app
 * does not trust X-Forwarded-For and does not lock accounts.
 *
 * A public website cannot prove the physical device. A phone browser with the employee
 * password still receives a web session. That session cannot bind a phone, redeem a recovery
 * code, or stand in for a native token.
 */

const UNAVAILABLE = {
  status: 503,
  body: {
    code: 'WEB_CHANNEL_UNAVAILABLE',
    message: 'Website sign-in is temporarily unavailable.',
  },
}

type GatewayEnv = { secret?: string; backendUrl?: string }
type FetchLike = (url: string, init: RequestInit) => Promise<{ status: number; json: () => Promise<unknown> }>

function usableSecret(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (value.length < 16 || value.length > 256) return ''
  if (/[\r\n\0]/.test(value)) return ''
  return value
}

function backendOrigin(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return ''
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return ''
  }
  if (url.username || url.password || url.search || url.hash) return ''
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
  const path = url.pathname.replace(/\/$/, '')
  if (path !== '' && path !== '/api') return ''
  return `${url.protocol}//${url.host}`
}

export async function forwardWebLogin(
  requestBody: unknown,
  env: GatewayEnv,
  fetchImpl: FetchLike = fetch,
) {
  const secret = usableSecret(env?.secret)
  const backendUrl = backendOrigin(env?.backendUrl)
  if (!secret || !backendUrl) return UNAVAILABLE

  const body = requestBody && typeof requestBody === 'object' ? requestBody as Record<string, unknown> : {}
  const mobile = typeof body.mobile === 'string' ? body.mobile.trim() : ''
  const password = typeof body.password === 'string' ? body.password.trim() : ''
  if (!mobile || !password || mobile.length > 32 || password.length > 200) {
    return { status: 400, body: { message: 'Official company number and password are required' } }
  }

  let response: { status: number; json: () => Promise<unknown> }
  try {
    response = await fetchImpl(`${backendUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CRM-Web-Channel': secret,
      },
      body: JSON.stringify({ mobile, password }),
      cache: 'no-store',
      redirect: 'manual',
    })
  } catch {
    return UNAVAILABLE
  }

  if (response.status >= 300 && response.status < 400) return UNAVAILABLE
  if (response.status >= 500) return UNAVAILABLE

  let payload: Record<string, unknown> = { message: UNAVAILABLE.body.message }
  try {
    const parsed = await response.json()
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      payload = { ...(parsed as Record<string, unknown>) }
      delete payload.secret
      delete payload.password
      delete payload.installationCredential
      if (response.status !== 200 && response.status !== 201) delete payload.token
      if (typeof payload.message === 'string' && payload.message.includes(secret)) {
        payload.message = UNAVAILABLE.body.message
      }
    }
  } catch {
    if (response.status !== 200 && response.status !== 201) return UNAVAILABLE
  }
  return { status: response.status, body: payload }
}
