/**
 * V1.2 §9.5 RET-07 — same rule as backend utils/schoolBilling.js.
 * A completed return creates one credit-note payment (adjustmentType 'credit_note', negative amount).
 * It is the return deduction (billable = sent − BDE return qty), applied once; it is never a payment.
 */
type PaymentLike = { amount?: number | string; adjustmentType?: string; status?: string }

export const isReturnCreditNote = (p: PaymentLike | null | undefined): boolean =>
  !!p && (p.adjustmentType === 'credit_note' || Number(p.amount) < 0)

/** Paid (non-credit-note) and the return credit (positive) of a list of Approved payments. */
export function splitPaidAndReturnCredit(payments: PaymentLike[]): { paid: number; returnCredit: number } {
  let paid = 0
  let returnCredit = 0
  for (const p of payments || []) {
    if (!p) continue
    if (isReturnCreditNote(p)) returnCredit += Math.abs(Number(p.amount) || 0)
    else paid += Number(p.amount) || 0
  }
  return { paid, returnCredit }
}
