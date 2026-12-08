import { describe, expect, it } from 'vitest'
import { portalSignIn } from './portal'

describe('portalSignIn', () => {
  it('signs in silently for the hinted account and returns to the page without the hint', () => {
    expect(portalSignIn('https://app.test/stats?month=2026-12&login_hint=me%40example.com', false))
      .toEqual({ loginHint: 'me@example.com', redirectStartPage: 'https://app.test/stats?month=2026-12' })
  })

  it('does nothing without a hint, with an empty hint, or when already signed in', () => {
    expect(portalSignIn('https://app.test/', false)).toBeNull()
    expect(portalSignIn('https://app.test/?login_hint=', false)).toBeNull()
    expect(portalSignIn('https://app.test/?login_hint=me%40example.com', true)).toBeNull()
  })
})
