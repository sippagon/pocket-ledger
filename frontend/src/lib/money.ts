import Decimal from 'decimal.js'
import { ui } from '@/lib/i18n'

/** Amounts arrive from the API as strings ("1250.00") and are summed with decimal.js, never floats (§4, §6). */
export type Money = string

const twoDecimals = new Intl.NumberFormat(ui.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * "฿1,250.00", "−฿1,250.00" (true minus sign), or "+฿1,250.00" when `signed`.
 * The base currency is THB-only in the MVP (§3.1).
 */
export function formatMoney(value: Decimal.Value, { signed = false } = {}): string {
  const d = new Decimal(value)
  const sign = d.lt(0) ? '−' : signed && d.gt(0) ? '+' : ''
  return `${sign}฿${twoDecimals.format(d.abs().toFixed(2) as Intl.StringNumericLiteral)}`
}

/** What an amount field accepts: digits with up to 2 decimals (the API refuses more), optionally a leading minus. */
export function isMoneyInput(value: string, { allowNegative = false } = {}): boolean {
  return (allowNegative ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/).test(value)
}

export function sumMoney(values: Decimal.Value[]): Decimal {
  return values.reduce<Decimal>((total, v) => total.plus(v), new Decimal(0))
}
