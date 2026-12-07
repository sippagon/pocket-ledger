import {
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
} from '@azure/msal-browser'

function requireEnv(key: string): string {
  const value = (import.meta.env[key] as string | undefined)?.trim()
  if (!value) throw new Error(`Missing required environment variable: ${key}`)
  return value
}

const apiScope = requireEnv('VITE_ENTRA_API_SCOPE')
const loginUri = `${window.location.origin}/login`

export const msalInstance = new PublicClientApplication({
  auth: {
    clientId: requireEnv('VITE_ENTRA_CLIENT_ID'),
    authority: requireEnv('VITE_ENTRA_AUTHORITY'),
    redirectUri: loginUri,
    postLogoutRedirectUri: loginUri,
  },
  // Session storage: tokens are dropped when the tab closes, never shared across tabs.
  cache: { cacheLocation: 'sessionStorage' },
})

/** Always shows Microsoft's account picker, so signing in is a deliberate account choice. */
export function signIn() {
  return msalInstance.loginRedirect({ scopes: [apiScope], prompt: 'select_account' })
}

/**
 * Signs out of this app only: clears its cached tokens but keeps the Microsoft session,
 * so other Microsoft sites stay signed in and the next sign-in needs no password.
 * The full page load to /login also drops all cached API data.
 */
export async function signOut() {
  await msalInstance.clearCache({ account: getAccount() })
  window.location.assign('/login')
}

export function getAccount(): AccountInfo | null {
  return msalInstance.getActiveAccount() ?? msalInstance.getAllAccounts()[0] ?? null
}

/** Silent token for the API. When the session can't be renewed silently, go back to /login (§7.6). */
export async function acquireApiToken(): Promise<string> {
  const account = getAccount()
  if (!account) throw new Error('Not signed in.')
  try {
    const result = await msalInstance.acquireTokenSilent({ scopes: [apiScope], account })
    return result.accessToken
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) {
      window.location.assign('/login?expired=1')
    }
    throw error
  }
}
