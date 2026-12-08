import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/lib/api/transactions'
import { amountMatches, NO_FILTERS, rangeOf } from './filters'

const txn = (amount: string) => ({ amount }) as Transaction

describe('more filters', () => {
  it('uses a date range only when both ends are set and in order', () => {
    expect(rangeOf({ ...NO_FILTERS, from: '2026-01-01', to: '2026-06-30' })).toEqual({ from: '2026-01-01', to: '2026-06-30' })
    expect(rangeOf({ ...NO_FILTERS, from: '2026-01-01' })).toBeNull()
    expect(rangeOf({ ...NO_FILTERS, from: '2026-07-01', to: '2026-06-30' })).toBeNull()
  })

  it('matches amounts within the bounds that are filled in and valid', () => {
    const between = amountMatches({ ...NO_FILTERS, min: '100', max: '500.50' })
    expect(['99.99', '100', '500.50', '500.51'].map((a) => between(txn(a)))).toEqual([false, true, true, false])
    expect(amountMatches({ ...NO_FILTERS, min: 'abc' })(txn('1'))).toBe(true) // invalid bound is ignored
  })
})
