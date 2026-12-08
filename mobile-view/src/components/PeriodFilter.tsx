import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import DateTimePicker from '../ui/SafeDateTimePicker';
import { colors } from '../theme/colors';

/** A period picked on screen: a whole month, one date, or a date range (YYYY-MM-DD, both ends included). */
export type Period = { from: string; to: string; kind: 'month' | 'range' };

const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => new Date(`${s}T00:00:00`);

export function monthPeriod(year: number, month: number): Period {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  return { from: ymd(first), to: ymd(last), kind: 'month' };
}

export function currentMonthPeriod(now = new Date()): Period {
  return monthPeriod(now.getFullYear(), now.getMonth());
}

/** "December 2026", "07 Dec 2026" or "01 Dec – 07 Dec 2026". */
export function periodLabel(p: Period): string {
  const from = parse(p.from);
  if (p.kind === 'month') return from.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const day = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  if (p.from === p.to) return day(from);
  return `${day(from)} – ${day(parse(p.to))}`;
}

/** The local calendar date (YYYY-MM-DD) of a timestamp. */
export function localDay(value?: string | Date | null): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? '' : ymd(d);
}

/** True when the day range [start, end] touches the period. */
export function overlapsPeriod(p: Period, start?: string | Date | null, end?: string | Date | null): boolean {
  const s = localDay(start);
  const e = localDay(end) || s;
  if (!s) return false;
  return s <= p.to && e >= p.from;
}

type LeaveLike = { startDate?: string; endDate?: string; dayType?: string; days?: number; allocation?: { date: string; fraction: number }[] };

/** Leave days of one leave that fall inside the period (half day = 0.5; uses the stored day-by-day allocation when there is one). */
export function leaveDaysInPeriod(l: LeaveLike, p: Period): number {
  if (Array.isArray(l.allocation) && l.allocation.length) {
    return l.allocation.filter((e) => e.date >= p.from && e.date <= p.to).reduce((n, e) => n + (Number(e.fraction) || 0), 0);
  }
  const s = localDay(l.startDate);
  const e = localDay(l.endDate) || s;
  if (!s) return 0;
  if (String(l.dayType || '').toLowerCase().startsWith('half')) return s >= p.from && s <= p.to ? 0.5 : 0;
  const from = s > p.from ? s : p.from;
  const to = e < p.to ? e : p.to;
  if (from > to) return 0;
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86400000) + 1;
}

/** The leave year (1 April – 31 March) that contains `now`. */
export function leaveYearPeriod(now = new Date()): Period {
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return { from: `${y}-04-01`, to: `${y + 1}-03-31`, kind: 'range' };
}

/** Days of one leave inside the period by how they were paid: paid (monthly leave or comp-off) and loss of pay. */
export function leavePayInPeriod(l: LeaveLike & { leaveType?: string }, p: Period): { paid: number; lop: number } {
  const entries = Array.isArray(l.allocation) ? (l.allocation as { date: string; fraction: number; source?: string }[]) : [];
  if (entries.length) {
    const inP = entries.filter((e) => e.date >= p.from && e.date <= p.to);
    const lop = inP.filter((e) => e.source === 'lop').reduce((n, e) => n + (Number(e.fraction) || 0), 0);
    const all = inP.reduce((n, e) => n + (Number(e.fraction) || 0), 0);
    return { paid: all - lop, lop };
  }
  const days = leaveDaysInPeriod(l, p);
  return l.leaveType === 'Unpaid Leave' ? { paid: 0, lop: days } : { paid: days, lop: 0 };
}

/** Distinct dates with a Start Day inside the period. */
export function presentDaysInPeriod(rows: { startTime?: string | null }[], p: Period): number {
  return new Set(rows.map((r) => localDay(r.startTime)).filter((d) => d && d >= p.from && d <= p.to)).size;
}

/**
 * Month stepper (‹ December 2026 ›) plus a calendar button to pick one date or a date range.
 * Picking: the From date shows that day at once; then the To calendar opens for a range (cancel it to keep one date).
 */
export default function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const [step, setStep] = useState<'none' | 'from' | 'to'>('none');
  const [pickedFrom, setPickedFrom] = useState<Date | null>(null);
  const today = new Date();
  const base = parse(value.from);
  const thisMonth = currentMonthPeriod();
  const isThisMonth = value.kind === 'month' && value.from === thisMonth.from;
  const nextMonthStart = new Date(base.getFullYear(), base.getMonth() + 1, 1);
  const canGoNext = value.kind !== 'month' || nextMonthStart <= today;

  const shift = (delta: number) => {
    const b = value.kind === 'month' ? base : parse(value.to);
    onChange(monthPeriod(b.getFullYear(), b.getMonth() + delta));
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <TouchableOpacity style={styles.arrow} onPress={() => shift(-1)} hitSlop={8} accessibilityLabel="Previous month">
          <Text style={styles.arrowText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.label} numberOfLines={1}>{periodLabel(value)}</Text>
        <TouchableOpacity
          style={[styles.arrow, !canGoNext && styles.disabled]}
          onPress={() => canGoNext && shift(1)}
          disabled={!canGoNext}
          hitSlop={8}
          accessibilityLabel="Next month"
        >
          <Text style={styles.arrowText}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.calBtn} onPress={() => setStep('from')} accessibilityLabel="Pick date or date range">
          <Text style={styles.calText}>📅 Dates</Text>
        </TouchableOpacity>
      </View>
      {!isThisMonth ? (
        <TouchableOpacity onPress={() => onChange(thisMonth)} hitSlop={6}>
          <Text style={styles.reset}>Back to this month</Text>
        </TouchableOpacity>
      ) : null}
      {step === 'from' ? (
        <DateTimePicker
          value={parse(value.from)}
          mode="date"
          maximumDate={today}
          onChange={(_e: any, d?: Date) => {
            if (!d) {
              setStep('none');
              return;
            }
            // Show that one date at once; the To calendar opens next for a range (cancel it to keep one date).
            // Android drops a second date dialog opened while the first is still closing, so wait a moment.
            const day = ymd(d);
            onChange({ from: day, to: day, kind: 'range' });
            setPickedFrom(d);
            setStep('none');
            setTimeout(() => setStep('to'), 400);
          }}
        />
      ) : null}
      {step === 'to' && pickedFrom ? (
        <DateTimePicker
          value={pickedFrom}
          mode="date"
          minimumDate={pickedFrom}
          maximumDate={today}
          onChange={(_e: any, d?: Date) => {
            const from = ymd(pickedFrom);
            const to = d ? ymd(d) : from;
            setStep('none');
            setPickedFrom(null);
            onChange({ from, to: to < from ? from : to, kind: 'range' });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', padding: 10, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  arrow: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F3F4F6', alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 22, color: colors.primaryDark, fontWeight: '700', marginTop: -2 },
  disabled: { opacity: 0.35 },
  label: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700', color: '#111827' },
  calBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.accent },
  calText: { color: colors.primaryDark, fontWeight: '700', fontSize: 13 },
  reset: { color: colors.primary, fontSize: 12, fontWeight: '600', textAlign: 'center', marginTop: 8 },
});
