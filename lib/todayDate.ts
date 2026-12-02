/** Local calendar date as YYYY-MM-DD (for date input min attributes). */
export function todayDateString(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function isBeforeToday(dateStr: string): boolean {
  if (!dateStr) return false
  return dateStr < todayDateString()
}

/** Expense dates: the last 45 days, today included (the server checks the same window). */
export const EXPENSE_BACKDATE_DAYS = 45

export function expenseDateBounds(): { min: string; max: string } {
  const d = new Date()
  d.setDate(d.getDate() - EXPENSE_BACKDATE_DAYS)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return { min: `${y}-${m}-${day}`, max: todayDateString() }
}
