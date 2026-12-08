import Decimal from 'decimal.js'
import { isMoneyInput } from '@/lib/money'

/** A share typed in the split dialog: 0–100 with up to 2 decimals. */
export const isPercent = (value: string) => /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100

/** total × percent, rounded to whole baht (half up): 30000 at 33.3% → "9990". */
export function shareAmount(total: Decimal.Value, percent: string): string {
  return new Decimal(total).times(percent).div(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString()
}

/** A budget as a share of the total, to one decimal: 7500 of 30000 → "25"; nothing for no total, no budget or an invalid one. */
export function percentOf(amount: string | undefined, total: Decimal.Value): string {
  if (!amount || !isMoneyInput(amount) || new Decimal(total).lte(0)) return ''
  return new Decimal(amount).div(total).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toString()
}

/** Sum of the valid shares (blank and invalid count as 0). */
export function allocated(percents: string[]): Decimal {
  return percents.filter(isPercent).reduce((sum, p) => sum.plus(p), new Decimal(0))
}
