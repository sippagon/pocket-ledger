import { describe, expect, it } from 'vitest'
import { allocated, isPercent, percentOf, shareAmount } from './split'

describe('budget split', () => {
  it('turns a share of the total into whole baht', () => {
    expect(shareAmount('30000', '25')).toBe('7500')
    expect(shareAmount('30000', '33.3')).toBe('9990')
    expect(shareAmount('1000', '12.35')).toBe('124') // 123.5 rounds half up
    expect(shareAmount('30000', '0')).toBe('0')
  })

  it('shows an existing budget as a share of the total', () => {
    expect(percentOf('7500', '30000')).toBe('25')
    expect(percentOf('10000', '30000')).toBe('33.3')
    expect(percentOf(undefined, '30000')).toBe('')
    expect(percentOf('100', '0')).toBe('')
    expect(percentOf('8000a', '30000')).toBe('') // half-typed input doesn't throw
  })

  it('accepts 0–100 with up to 2 decimals and sums only valid shares', () => {
    expect([isPercent('25'), isPercent('12.5'), isPercent('100'), isPercent('100.5'), isPercent('-1'), isPercent('1.234')])
      .toEqual([true, true, true, false, false, false])
    expect(allocated(['25', '12.5', '', 'x']).toString()).toBe('37.5')
  })
})
