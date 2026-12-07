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

/**
 * Month stepper (‹ December 2026 ›) plus a calendar button to pick one date or a date range.
 * Picking: choose the From date, then the To date; cancel the second one to keep a single date.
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
            setPickedFrom(d);
            setStep('to');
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
