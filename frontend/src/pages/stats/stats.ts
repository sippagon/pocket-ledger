import Decimal from 'decimal.js'
import type { CategoryKind } from '@/lib/api/categories'
import type { Transaction } from '@/lib/api/transactions'
import { sumMoney } from '@/lib/money'

export type CategoryTotal = { categoryId: string; total: Decimal; count: number; share: Decimal }

/**
 * §9.4 S4: totals per category for one kind, largest first, with each one's share of the kind's total (0–100).
 * Transfers are excluded; a transfer's fee is an expense row in Fees & Charges and counts there.
 */
export function categoryTotals(rows: Transaction[], kind: CategoryKind): { total: Decimal; categories: CategoryTotal[] } {
  const byCategory = new Map<string, { total: Decimal; count: number }>()
  for (const t of rows) {
    if (t.type !== kind || !t.categoryId) continue
    const entry = byCategory.get(t.categoryId) ?? { total: new Decimal(0), count: 0 }
    byCategory.set(t.categoryId, { total: entry.total.plus(t.amount), count: entry.count + 1 })
  }
  const total = sumMoney([...byCategory.values()].map((c) => c.total))
  const categories = [...byCategory.entries()]
    .map(([categoryId, c]) => ({ categoryId, ...c, share: total.isZero() ? new Decimal(0) : c.total.div(total).times(100) }))
    .sort((a, b) => b.total.comparedTo(a.total))
  return { total, categories }
}
