import { expect, it } from 'vitest'
import type { Transaction } from '@/lib/api/transactions'
import { categoryTotals } from './stats'

const txn = (type: Transaction['type'], amount: string, categoryId: string | null): Transaction => ({
  id: crypto.randomUUID(), type, amount, categoryId, date: '2026-12-07', time: '12:00:00', accountId: 'a',
  toAccountId: type === 'Transfer' ? 'b' : null, note: null, linkedTxnId: null, fee: null, version: '',
})

const rows = [
  txn('Expense', '120.10', 'food'),
  txn('Expense', '79.90', 'food'),
  txn('Expense', '300', 'rent'),
  txn('Expense', '25', 'fees'),
  txn('Income', '45000', 'salary'),
  txn('Transfer', '500', null),
]

it('ranks one kind by total, with counts and exact shares', () => {
  const { total, categories } = categoryTotals(rows, 'Expense')
  expect(total.toString()).toBe('525')
  expect(categories.map((c) => [c.categoryId, c.total.toString(), c.count])).toEqual([
    ['rent', '300', 1], ['food', '200', 2], ['fees', '25', 1],
  ])
  expect(categories[0].share.toFixed(2)).toBe('57.14')
})

it('returns nothing for a kind with no rows', () => {
  expect(categoryTotals(rows.filter((t) => t.type !== 'Income'), 'Income')).toMatchObject({ categories: [] })
})
