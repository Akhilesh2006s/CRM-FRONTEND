const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const test = require('node:test');

const library = import(pathToFileURL(join(__dirname, '../src/lib/payableTravel.ts')).href);

test('missing or pending server data keeps Bike/Car claims locked while legacy forms stay editable', async () => {
  const { reimbursementState } = await library;
  assert.deepEqual(reimbursementState(null, 'Bike'), { locked: true, ready: false, quote: undefined });
  assert.equal(reimbursementState({ status: 'unavailable' }, 'Car').locked, false);
  assert.equal(reimbursementState({ status: 'pending', closed: true }, 'Bike').ready, false);
  assert.equal(reimbursementState(null, 'Bus').locked, false);
  const quote = { amount: 12, km: 3, rate: 4, legIds: ['return_home'] };
  assert.equal(reimbursementState({ status: 'pending', closed: true, claims: { Bike: quote } }, 'Bike').quote, quote);
});

test('check-in sends only the current quote ID and vehicle, and rejects expiry at the boundary', async () => {
  const { lockedLabel, quoteFields } = await library;
  const quote = { quoteId: 'server-id', expiresAt: new Date(1000).toISOString(), leg: { vehicle: 'Bike', distanceKm: 0 } };
  assert.deepEqual(quoteFields(quote, 999), { quoteId: 'server-id', vehicle: 'Bike' });
  assert.throws(() => quoteFields(quote, 1000), /expired/);
  assert.equal(lockedLabel(quote.leg), 'Locked road distance: 0.00 km');
  assert.equal(lockedLabel(quote.leg, true), 'Quoted road distance: 0.00 km');
  assert.match(lockedLabel({ pendingReason: 'google_unavailable' }), /needs review/);
});

test('route and frozen evidence distinguish raw GPS, fallback, return, and rejected reservations', async () => {
  const { payableDayLines, frozenTravelLines } = await library;
  const leg = { kind: 'return_home', fallbackKm: 3, payableKm: 3, claimStatus: 'Rejected' };
  const display = payableDayLines({ status: 'pending', plannedKm: 0, fallbackKm: 3, payableKm: 3, legs: [leg] }, 9);
  assert.match(display[0], /Reviewed GPS 3.00 km.*Payable 3.00 km/);
  assert.match(display[1], /Actual GPS \(monitoring\): 9.00 km/);
  assert.match(display.at(-1), /Return home.*Claim: Rejected/);
  assert.deepEqual(frozenTravelLines({ distanceKm: 3, amount: 12, ratePerKm: 4, legs: [{ source: 'reviewed_gps', evidence: leg }] }),
    ['3.00 km × ₹4/km = ₹12.00', 'Return home · Reviewed GPS · 3.00 km']);
});
