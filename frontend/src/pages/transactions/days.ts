import Decimal from 'decimal.js'
import type { Transaction } from '@/lib/api/transactions'
import { sumMoney } from '@/lib/money'

export type Totals = { income: Decimal; expense: Decimal; incomeCount: number; expenseCount: number }
export type Day = Totals & { date: string; rows: Transaction[] }

/** Income and expense; transfers are excluded (a transfer's fee is an expense row of its own). */
export function totals(rows: Transaction[]): Totals {
  const income = rows.filter((t) => t.type === 'Income')
  const expense = rows.filter((t) => t.type === 'Expense')
  return {
    income: sumMoney(income.map((t) => t.amount)),
    expense: sumMoney(expense.map((t) => t.amount)),
    incomeCount: income.length,
    expenseCount: expense.length,
  }
}

/** Newest day first; within a day, newest time first (§9.4 S2). */
export function groupByDay(rows: Transaction[]): Day[] {
  const byDate = new Map<string, Transaction[]>()
  for (const t of rows) {
    const day = byDate.get(t.date)
    if (day) day.push(t)
    else byDate.set(t.date, [t])
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => {
      const sorted = list.toSorted((a, b) => b.time.localeCompare(a.time))
      return { date, rows: sorted, ...totals(sorted) }
    })
}
