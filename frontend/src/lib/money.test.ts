import { describe, expect, it } from 'vitest'
import { formatMoney, signedAmount, sumMoney } from '@/lib/money'

describe('formatMoney', () => {
  it.each([
    ['1250', '฿1,250.00'],
    ['1250.5', '฿1,250.50'],
    ['-12300', '−฿12,300.00'],
    ['0', '฿0.00'],
    ['-0', '฿0.00'],
    ['0.005', '฿0.01'],
  ])('%s → %s', (value, expected) => {
    expect(formatMoney(value)).toBe(expected)
  })

  it('adds a plus sign only when asked', () => {
    expect(formatMoney('45000', { signed: true })).toBe('+฿45,000.00')
    expect(formatMoney('0', { signed: true })).toBe('฿0.00')
  })
})

describe('sumMoney', () => {
  it('adds exactly, with no float drift', () => {
    expect(sumMoney(['0.1', '0.2']).toString()).toBe('0.3')
    expect(sumMoney([]).toString()).toBe('0')
  })
})

describe('signedAmount', () => {
  it('signs and colors by type; transfers stay unsigned', () => {
    expect(signedAmount('Income', '1250')).toEqual(['+฿1,250.00', 'text-income'])
    expect(signedAmount('Expense', '1250')).toEqual(['−฿1,250.00', 'text-expense'])
    expect(signedAmount('Transfer', '1250')).toEqual(['฿1,250.00', 'text-muted-foreground'])
  })
})
