export type Vehicle = 'Bike' | 'Car';
export type RouteLeg = { kind?: string; schoolName?: string; visitId?: string; attendanceId?: string; legacyReviewEligible?: boolean; vehicle?: Vehicle; distanceKm?: number; claimId?: string; claimStatus?: string;
  plannedKm?: number | null; fallbackKm?: number | null; payableKm?: number | null; pendingReason?: string | null };
export type RouteQuote = { quoteId: string; expiresAt: string; leg: RouteLeg };
export type GpsInterval = { startAt: string; endAt: string };
export type LegacyVehicle = { visitId: string; vehicle: Vehicle };
export type PayableDay = { day?: string; status: 'unavailable' | 'pending' | 'ready'; closed?: boolean; plannedKm?: number;
  fallbackKm?: number; payableKm?: number; legs: RouteLeg[];
  claims?: Record<Vehicle, { km: number; amount: number | null; rate: number; legIds: string[] }>;
  sessions?: { id: string; startAt: string; endAt?: string; personalIntervals: GpsInterval[]; legacyVehicles?: LegacyVehicle[]; reviewedAt?: string }[] };
export type FrozenTravel = { distanceKm: number; ratePerKm: number; amount: number;
  legs: { key: string; source: string; evidence: RouteLeg }[] };

const reasons: Record<string, string> = {
  missing_origin: 'Start location or previous school needs verification',
  unverified_destination: 'School coordinates need verification',
  google_unavailable: 'Google Routes unavailable. GPS fallback needs review',
  personal_travel_review_required: 'Personal travel review required',
  insufficient_gps_coverage: 'Insufficient GPS coverage',
  home_arrival_unverified: 'Home arrival needs verification',
  missing_home: 'Return-home location needs configuration',
  unverified_checkout: 'School checkout needs verification',
  quote_required: 'No locked route quote',
  legacy_quote_review_required: 'An administrator must verify the travel mode and GPS evidence',
  attendance_review_required: 'Attendance review required',
  ambiguous_travel_window: 'GPS travel window overlaps an unverified visit',
};

export function distanceLabel(km: number | null | undefined) {
  return km == null ? 'Pending' : `${km.toFixed(2)} km`;
}

export function pendingLabel(reason?: string | null) {
  return reason ? reasons[reason] || 'Pending route review' : '';
}

export function lockedLabel(leg: RouteLeg, preview = false) {
  return leg.distanceKm == null ? pendingLabel(leg.pendingReason) || 'Distance pending'
    : `${preview ? 'Quoted' : 'Locked'} road distance: ${distanceLabel(leg.distanceKm)}`;
}

export function quoteFields(quote: RouteQuote | null, now = Date.now()) {
  if (!quote) return {};
  if (!(Date.parse(quote.expiresAt) > now)) throw new Error('Route quote expired. Refresh the preview before checking in.');
  return { quoteId: quote.quoteId, vehicle: quote.leg.vehicle };
}

export function reimbursementState(route: PayableDay | null, vehicle: string) {
  if (vehicle !== 'Bike' && vehicle !== 'Car') return { locked: false, ready: true, quote: undefined };
  const locked = route?.status !== 'unavailable';
  const quote = route?.claims?.[vehicle];
  return { locked, ready: !locked || Boolean(route?.closed && quote?.amount), quote };
}

export function frozenTravelLines(travel: FrozenTravel) {
  return [
    `${distanceLabel(travel.distanceKm)} × ₹${travel.ratePerKm}/km = ₹${travel.amount.toFixed(2)}`,
    ...travel.legs.map(({ source, evidence }) => `${evidence.schoolName || (evidence.kind === 'return_home' ? 'Return home' : 'School leg')} · ${source === 'reviewed_gps' ? 'Reviewed GPS' : 'Google road'} · ${distanceLabel(evidence.payableKm)}`),
  ];
}

export function payableDayLines(day: PayableDay, rawGpsKm?: number) {
  return [
    `Planned ${distanceLabel(day.plannedKm)} · Reviewed GPS ${distanceLabel(day.fallbackKm)} · Payable ${distanceLabel(day.payableKm)}`,
    ...(rawGpsKm == null ? [] : [`Actual GPS (monitoring): ${distanceLabel(rawGpsKm)}`]),
    ...(day.status === 'pending' ? ['Some travel is pending verification or review.'] : []),
    ...day.legs.map((leg) => [
      leg.schoolName || (leg.kind === 'return_home' ? 'Return home' : 'School leg'),
      leg.vehicle,
      `Planned ${distanceLabel(leg.plannedKm)}`,
      ...(leg.fallbackKm != null ? [`GPS ${distanceLabel(leg.fallbackKm)}`] : []),
      `Payable ${distanceLabel(leg.payableKm)}`,
      pendingLabel(leg.pendingReason),
      leg.claimStatus && `Claim: ${leg.claimStatus}`,
    ].filter(Boolean).join(' · ')),
  ];
}
