/**
 * GPS sent with a Submit (spec 3.3). Same shape as the app (mobile-view/src/services/location.ts):
 * a fresh fix, or `{ error, status }` so the server logs the failed capture. Never a made-up location.
 */
export type SubmitGps =
  | { latitude: number; longitude: number; accuracy?: number; capturedAt?: string; ageMs?: number }
  | { error: string; status: 'denied' | 'timeout' | 'unavailable' | 'failed' }

/**
 * Never throws. `warning` is non-empty when no location was captured; the page must show it.
 */
export function captureSubmitGps(timeoutMs = 15000): Promise<{ gps: SubmitGps; warning: string }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        gps: { error: 'Location is not available in this browser', status: 'unavailable' },
        warning: 'Location not captured: this browser does not provide location.',
      })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          gps: {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            capturedAt: new Date(pos.timestamp || Date.now()).toISOString(),
            // Age measured in the browser (server uses it without clock skew; > 2 min = stale).
            ageMs: Math.max(0, Date.now() - (pos.timestamp || Date.now())),
          },
          warning: '',
        }),
      (err) => {
        const status = err.code === 1 ? 'denied' : err.code === 3 ? 'timeout' : 'unavailable'
        const message =
          status === 'denied'
            ? 'Location permission was denied'
            : status === 'timeout'
              ? 'Location request timed out'
              : err.message || 'Location unavailable'
        resolve({ gps: { error: message, status }, warning: `Location not captured: ${message}.` })
      },
      // maximumAge 0: a fresh reading, never an old cached one.
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    )
  })
}
