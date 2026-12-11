import { useEffect, useState } from 'react';
import { apiService } from './api';
import type { PayableDay, RouteQuote, Vehicle } from '../lib/payableTravel';

export async function previewSchoolRoute(schoolCode: string | undefined, vehicle: Vehicle): Promise<RouteQuote | null> {
  if (!schoolCode?.trim()) return null;
  try {
    return await apiService.post('/field-day/visits/route-preview', { schoolCode, vehicle });
  } catch (error: any) {
    if (error.response?.data?.code === 'LEGACY_ATTENDANCE') return null;
    throw error;
  }
}

export function useSchoolQuote(schoolCode: string | undefined, vehicle: Vehicle, enabled: boolean) {
  const [result, setResult] = useState<{ key: string; revision: number; quote: RouteQuote | null; error?: string }>();
  const [revision, setRevision] = useState(0);
  const key = enabled ? `${schoolCode || ''}:${vehicle}` : '';
  useEffect(() => {
    if (!key) return;
    let active = true;
    previewSchoolRoute(schoolCode, vehicle).then(
      (quote) => { if (active) setResult({ key, revision, quote }); },
      (error) => { if (active) setResult({ key, revision, quote: null, error: error.message || 'Could not preview route.' }); },
    );
    return () => { active = false; };
  }, [key, revision, schoolCode, vehicle]);
  const current = key && result?.key === key && result.revision === revision ? result : undefined;
  return { quote: current?.quote || null, error: current?.error, loading: Boolean(key && !current),
    refresh: () => setRevision((n) => n + 1) };
}

export function usePayableDay(date: string, enabled = true, revision = 0) {
  const [result, setResult] = useState<{ date: string; revision: number; route: PayableDay }>();
  useEffect(() => {
    if (!enabled || !date) return;
    let active = true;
    apiService.get(`/field-day/payable-route?date=${encodeURIComponent(date)}`).then(
      (route: PayableDay) => { if (active) setResult({ date, revision, route }); },
      () => { if (active) setResult(undefined); },
    );
    return () => { active = false; };
  }, [date, enabled, revision]);
  return enabled && result?.date === date && result.revision === revision ? result.route : null;
}
