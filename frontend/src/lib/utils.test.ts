import { describe, expect, it } from 'vitest'
import { initials } from '@/lib/utils'

describe('initials', () => {
  it.each([
    ['Sippagon Nimsaun', 'SN'],
    ['  ada   lovelace byron ', 'AL'],
    ['Cher', 'C'],
    ['', '?'],
    [null, '?'],
  ])('%s → %s', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})
