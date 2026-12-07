import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/lib/api/transactions'
import { groupByDay, totals } from './days'

const txn = (id: string, date: string, time: string, type: Transaction['type'], amount: string): Transaction => ({
  id, date, time, type, amount, accountId: 'a', toAccountId: null, categoryId: null, note: null, linkedTxnId: null, fee: null, version: '',
})

const rows = [
  txn('lunch', '2026-12-05', '12:00:00', 'Expense', '120.10'),
  txn('salary', '2026-12-07', '09:00:00', 'Income', '45000'),
  txn('top-up', '2026-12-07', '09:30:00', 'Transfer', '500'),
  txn('fee', '2026-12-07', '09:30:00', 'Expense', '25'),
  txn('coffee', '2026-12-07', '08:00:00', 'Expense', '65.20'),
]

describe('groupByDay', () => {
  it('orders days and rows newest first', () => {
    const days = groupByDay(rows)
    expect(days.map((d) => d.date)).toEqual(['2026-12-07', '2026-12-05'])
    expect(days[0].rows.map((t) => t.id)).toEqual(['top-up', 'fee', 'salary', 'coffee'])
  })

  it('totals each day without transfers, in exact decimals', () => {
    const [today, earlier] = groupByDay(rows)
    expect(today.income.toString()).toBe('45000')
    expect(today.expense.toString()).toBe('90.2')
    expect(earlier.expense.toString()).toBe('120.1')
  })
})

it('counts income and expense rows', () => {
  expect(totals(rows)).toMatchObject({ incomeCount: 1, expenseCount: 3 })
})
