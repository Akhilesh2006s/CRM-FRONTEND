'use client'

import { useState } from 'react'

/** A period picked on screen: a whole month, one date, or a date range (YYYY-MM-DD, both ends included). */
export type Period = { from: string; to: string; kind: 'month' | 'range' }

const pad = (n: number) => String(n).padStart(2, '0')
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (s: string) => new Date(`${s}T00:00:00`)

export function monthPeriod(year: number, month: number): Period {
  return { from: ymd(new Date(year, month, 1)), to: ymd(new Date(year, month + 1, 0)), kind: 'month' }
}

export function currentMonthPeriod(now = new Date()): Period {
  return monthPeriod(now.getFullYear(), now.getMonth())
}

/** "December 2026", "07 Dec 2026" or "01 Dec 2026 – 07 Dec 2026". */
export function periodLabel(p: Period): string {
  const from = parse(p.from)
  if (p.kind === 'month') return from.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  const day = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  return p.from === p.to ? day(from) : `${day(from)} – ${day(parse(p.to))}`
}

/** The local calendar date (YYYY-MM-DD) of a timestamp. */
export function localDay(value?: string | Date | null): string {
  if (!value) return ''
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? '' : ymd(d)
}

/** True when the day range [start, end] touches the period. */
export function overlapsPeriod(p: Period, start?: string | Date | null, end?: string | Date | null): boolean {
  const s = localDay(start)
  const e = localDay(end) || s
  if (!s) return false
  return s <= p.to && e >= p.from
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

/** Month stepper plus From / To date pickers (same choices as the app's PeriodFilter). */
export function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const today = ymd(new Date())
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const base = parse(value.kind === 'month' ? value.from : value.to)
  const thisMonth = currentMonthPeriod()
  const isThisMonth = value.kind === 'month' && value.from === thisMonth.from
  const canGoNext = value.kind !== 'month' || ymd(new Date(base.getFullYear(), base.getMonth() + 1, 1)) <= today
  const shift = (delta: number) => onChange(monthPeriod(base.getFullYear(), base.getMonth() + delta))
  const apply = () => {
    if (!from) return
    const end = to && to >= from ? to : from
    onChange({ from, to: end, kind: 'range' })
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3">
      <button type="button" onClick={() => shift(-1)} className="h-8 w-8 rounded-full bg-neutral-100 text-lg font-bold" aria-label="Previous month">‹</button>
      <input
        type="month"
        value={value.from.slice(0, 7)}
        max={today.slice(0, 7)}
        onChange={(e) => {
          const [y, m] = e.target.value.split('-').map(Number)
          if (y && m) onChange(monthPeriod(y, m - 1))
        }}
        className="rounded-md border px-2 py-1 text-sm"
        aria-label="Month"
      />
      <button type="button" onClick={() => canGoNext && shift(1)} disabled={!canGoNext} className="h-8 w-8 rounded-full bg-neutral-100 text-lg font-bold disabled:opacity-40" aria-label="Next month">›</button>
      <span className="mx-1 text-neutral-300">|</span>
      <label className="text-sm text-neutral-600">From</label>
      <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} className="rounded-md border px-2 py-1 text-sm" />
      <label className="text-sm text-neutral-600">To</label>
      <input type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} className="rounded-md border px-2 py-1 text-sm" />
      <button type="button" onClick={apply} disabled={!from} className="rounded-md bg-blue-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50">Search</button>
      {!isThisMonth && (
        <button type="button" onClick={() => { setFrom(''); setTo(''); onChange(thisMonth) }} className="text-sm font-medium text-blue-600">Back to this month</button>
      )}
      <span className="ml-auto text-sm font-semibold text-neutral-800">{periodLabel(value)}</span>
    </div>
  )
}
