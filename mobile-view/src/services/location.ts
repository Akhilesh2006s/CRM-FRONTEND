import * as Location from 'expo-location';
import { apiService } from './api';

export interface LocationData {
  latitude: number;
  longitude: number;
  /** Metres; how sure the phone is of the fix. */
  accuracy?: number;
  /** True when only the phone's older last-known fix was available (not a fresh reading). */
  stale?: boolean;
  /** When the fix was taken (ISO). */
  capturedAt?: string;
  /** Age of the fix in ms, measured on the phone (server uses it without clock skew). */
  ageMs?: number;
}

/** GPS-05: a fix older than this is stale (never passed off as a fresh reading). Same as the server. */
export const STALE_FIX_MS = 2 * 60 * 1000;

export class LocationPermissionError extends Error {
  constructor() {
    super('Location permission is off. Allow location access for this app in your phone settings, then try again.');
    this.name = 'LocationPermissionError';
  }
}

export const getCurrentLocation = async (
  { requestPermission = true }: { requestPermission?: boolean } = {},
): Promise<LocationData> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== 'granted' && requestPermission && permission.canAskAgain) {
      permission = await Location.requestForegroundPermissionsAsync();
    }

    if (permission.status !== 'granted') {
      throw new LocationPermissionError();
    }

    // A GPS fix can stall indoors on some Android phones and never resolve, so give up after
    // 20 seconds and fall back to the phone's last known position.
    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => resolve(null), 20000);
      }),
    ]);
    // Fallback: the phone's last-known fix. Any fix older than 2 minutes is marked stale.
    const location = fresh ?? await Location.getLastKnownPositionAsync();

    if (!location) {
      throw new Error('Could not get your location. Turn on GPS / Location, move near a window and try again.');
    }

    const takenAt = Number(location.timestamp) || Date.now();
    const ageMs = Math.max(0, Date.now() - takenAt);
    return {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy ?? undefined,
      stale: ageMs > STALE_FIX_MS,
      capturedAt: new Date(takenAt).toISOString(),
      ageMs,
    };
  } catch (error) {
    if (!(error instanceof LocationPermissionError)) {
      console.error('Error getting location:', error);
    }
    throw error;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
};

/**
 * Pincode (and town) for a GPS point: the phone's own address lookup first, then the server
 * (some phones return no postal code). Returns '' for pincode when neither knows it.
 */
export const getPincodeFromLocation = async (loc: LocationData): Promise<{ pincode: string; town: string }> => {
  let pincode = '';
  let town = '';
  try {
    const [place] = await Location.reverseGeocodeAsync(loc);
    const code = String(place?.postalCode || '').replace(/\D/g, '');
    if (code.length === 6) pincode = code;
    town = place?.city || place?.subregion || place?.district || '';
  } catch {
    // fall through to the server lookup
  }
  if (!pincode) {
    try {
      const res: any = await apiService.get(`/location/pincode-from-coords?lat=${loc.latitude}&lng=${loc.longitude}`);
      if (res?.pincode) pincode = String(res.pincode);
      if (!town && res?.town) town = String(res.town);
    } catch {
      // caller shows "could not detect"
    }
  }
  return { pincode, town };
};

export const getTownFromPincode = async (pincode: string): Promise<{ town: string; district?: string; state?: string }> => {
  try {
    if (!pincode || pincode.length !== 6) {
      throw new Error('Valid 6-digit pincode is required');
    }

    const response = await apiService.get(`/location/get-town?pincode=${pincode}`);
    return response;
  } catch (error: any) {
    console.error('Error getting town from pincode:', error);
    throw new Error(error.message || 'Failed to get town from pincode');
  }
};


/** GPS sent with a Submit (spec 3.3): a fix, or the reason there is none. Never a made-up location. */
export type SubmitGps =
  | { latitude: number; longitude: number; accuracy?: number; stale?: boolean; capturedAt?: string; ageMs?: number }
  | { error: string; status: 'denied' | 'timeout' | 'unavailable' | 'failed' };

/**
 * Location for a Submit button. Never throws: on failure it returns `{ error, status }` (sent to the
 * server so the failed capture is logged) plus a `warning` the screen must show to the user.
 */
export const captureSubmitGps = async (): Promise<{ gps: SubmitGps; warning: string }> => {
  try {
    const loc = await getCurrentLocation();
    const gps = { latitude: loc.latitude, longitude: loc.longitude, accuracy: loc.accuracy, stale: loc.stale, capturedAt: loc.capturedAt, ageMs: loc.ageMs };
    return { gps, warning: loc.stale ? 'Only a location older than 2 minutes was available; it was saved as an old (stale) location.' : '' };
  } catch (error: any) {
    const denied = error instanceof LocationPermissionError;
    const message = String(error?.message || 'Could not get your location.');
    return {
      gps: { error: message, status: denied ? 'denied' : /timed? ?out/i.test(message) ? 'timeout' : 'unavailable' },
      warning: `Location not captured: ${message}`,
    };
  }
};
