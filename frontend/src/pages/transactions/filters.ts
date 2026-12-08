import Decimal from 'decimal.js'
import type { Transaction } from '@/lib/api/transactions'
import { isMoneyInput } from '@/lib/money'

/** §3.2 filters beyond the month: a date range across months and an amount range. Empty strings mean "not set". */
export type MoreFilterValues = { from: string; to: string; min: string; max: string }
export const NO_FILTERS: MoreFilterValues = { from: '', to: '', min: '', max: '' }

/** The date range, when both ends are set and in order; otherwise the page keeps its month. */
export const rangeOf = ({ from, to }: MoreFilterValues) => (from && to && from <= to ? { from, to } : null)

/** Amount bounds that are filled in and valid (either may be missing). */
export function amountMatches({ min, max }: MoreFilterValues): (t: Transaction) => boolean {
  const lo = isMoneyInput(min) ? new Decimal(min) : null
  const hi = isMoneyInput(max) ? new Decimal(max) : null
  return (t) => (!lo || lo.lte(t.amount)) && (!hi || hi.gte(t.amount))
}
