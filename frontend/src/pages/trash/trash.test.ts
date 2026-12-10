import { describe, expect, it } from 'vitest'
import { daysLeft } from './trash'

describe('daysLeft', () => {
  const deleted = '2026-12-01T10:00:00Z'

  it('counts 30 days from the deletion, a part day as one', () => {
    expect(daysLeft(deleted, 30, new Date('2026-12-01T10:00:00Z'))).toBe(30)
    expect(daysLeft(deleted, 30, new Date('2026-12-01T10:00:01Z'))).toBe(30)
    expect(daysLeft(deleted, 30, new Date('2026-12-30T10:00:00Z'))).toBe(1)
    expect(daysLeft(deleted, 30, new Date('2026-12-31T09:59:59Z'))).toBe(1)
  })

  it('is 0 once the row is due to go', () => {
    expect(daysLeft(deleted, 30, new Date('2026-12-31T10:00:00Z'))).toBe(0)
    expect(daysLeft(deleted, 30, new Date('2027-01-05T00:00:00Z'))).toBe(0)
  })
})
