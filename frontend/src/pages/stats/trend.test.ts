import { describe, expect, it } from 'vitest'
import type { TrendPeriod } from '@/lib/api/summary'
import { average, OTHER, stackTrend } from './trend'

const period = (month: number, totals: Record<string, string>): TrendPeriod =>
  ({ year: 2026, month, totals })

describe('category trend', () => {
  const periods = [period(1, { food: '300', rent: '9000', gym: '50' }), period(2, { food: '500', fun: '20' }), period(3, {})]

  it('keeps the largest categories over the range and folds the rest into Other', () => {
    const { ids, rows } = stackTrend(periods, 2)
    expect(ids).toEqual(['rent', 'food', OTHER])
    expect(rows).toEqual([
      { rent: 9000, food: 300, [OTHER]: 50 },
      { rent: 0, food: 500, [OTHER]: 20 },
      { rent: 0, food: 0, [OTHER]: 0 },
    ])
  })

  it('averages a category over every period, empty ones included', () => {
    expect(average(periods, 'food').toString()).toBe('266.66666666666666667')
  })
})
