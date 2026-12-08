/**
 * §3.2 portal single sign-on: the portal links here with `?login_hint=<email>`. With no session yet, sign in without
 * any screen for that account, then come back to the same page without the hint. Null: nothing to do (no hint, or
 * already signed in; a signed-in tab never bounces).
 */
export function portalSignIn(href: string, signedIn: boolean): { loginHint: string; redirectStartPage: string } | null {
  const url = new URL(href)
  const loginHint = url.searchParams.get('login_hint')?.trim()
  if (!loginHint || signedIn) return null
  url.searchParams.delete('login_hint')
  return { loginHint, redirectStartPage: url.toString() }
}
