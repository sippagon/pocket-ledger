import { describe, expect, it } from 'vitest'
import { monthKey, parseMonthKey, periodContaining, periodLabel, periodOf, shiftPeriod } from '@/lib/period'

describe('periodOf', () => {
  it.each([
    [2026, 12, 1, '2026-12-01', '2026-12-31'],
    [2026, 12, 25, '2026-12-25', '2027-01-24'],
    [2026, 1, 31, '2026-01-31', '2026-02-27'], // February has no 31st: it starts on the 28th
    [2026, 2, 31, '2026-02-28', '2026-03-30'],
    [2028, 2, 31, '2028-02-29', '2028-03-30'], // leap year
  ])('%i-%i with start day %i → %s … %s', (y, m, d, from, to) => {
    expect(periodOf(y, m, d)).toEqual({ year: y, month: m, from, to })
  })
})

describe('periodContaining', () => {
  it.each([
    ['2026-12-07', 1, 2026, 12],
    ['2026-12-24', 25, 2026, 11],
    ['2026-12-25', 25, 2026, 12],
    ['2026-01-10', 25, 2025, 12],
    ['2026-02-28', 31, 2026, 2],
    ['2026-02-27', 31, 2026, 1],
  ])('%s with start day %i is in %i-%i', (date, d, y, m) => {
    expect(periodContaining(date, d)).toMatchObject({ year: y, month: m })
  })
})

describe('shiftPeriod', () => {
  it('crosses year boundaries both ways', () => {
    expect(shiftPeriod(periodOf(2026, 12, 1), 1, 1)).toMatchObject({ year: 2027, month: 1 })
    expect(shiftPeriod(periodOf(2026, 1, 1), -1, 1)).toMatchObject({ year: 2025, month: 12 })
  })
})

describe('month keys', () => {
  it('round-trips a period through ?month=', () => {
    expect(monthKey(periodOf(2026, 3, 25))).toBe('2026-03')
    expect(parseMonthKey('2026-03', 25)).toEqual(periodOf(2026, 3, 25))
  })

  it.each([null, '', '2026-13', '2026-3', 'x'])('rejects %s', (key) => {
    expect(parseMonthKey(key, 1)).toBeNull()
  })
})

it('labels a period by its month', () => {
  expect(periodLabel(periodOf(2026, 12, 25))).toBe('December 2026')
})
