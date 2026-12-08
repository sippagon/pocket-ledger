import Decimal from 'decimal.js'
import type { TrendPeriod } from '@/lib/api/summary'
import { sumMoney } from '@/lib/money'

export const OTHER = 'other'

/**
 * Ranks categories by their total over all periods and keeps the top `keep`; the rest fold into OTHER per period.
 * Returns the series ids (largest first, OTHER last when used) and each period's totals as numbers for the chart.
 */
export function stackTrend(periods: TrendPeriod[], keep: number) {
  const overall = new Map<string, Decimal>()
  for (const p of periods) for (const [id, v] of Object.entries(p.totals)) overall.set(id, (overall.get(id) ?? new Decimal(0)).plus(v))
  const ranked = [...overall.entries()].sort(([, a], [, b]) => b.comparedTo(a)).map(([id]) => id)
  const kept = ranked.slice(0, keep)
  const folded = new Set(ranked.slice(keep))
  const rows = periods.map((p) => {
    const row: Record<string, number> = {}
    for (const id of kept) row[id] = Number(p.totals[id] ?? 0)
    if (folded.size) row[OTHER] = sumMoney(Object.entries(p.totals).filter(([id]) => folded.has(id)).map(([, v]) => v)).toNumber()
    return row
  })
  return { ids: folded.size ? [...kept, OTHER] : kept, rows }
}

/** One category's average per period over the range, periods with nothing included. */
export function average(periods: TrendPeriod[], categoryId: string): Decimal {
  return sumMoney(periods.map((p) => p.totals[categoryId] ?? 0)).div(periods.length)
}
