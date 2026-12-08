import { useIsAuthenticated } from '@azure/msal-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { clearPersistedCache } from '@/lib/api/cache'
import { ApiError } from '@/lib/api/client'
import { useMe } from '@/lib/api/me'
import { AccessDeniedPage } from '@/pages/AccessDeniedPage'
import { ui } from '@/lib/i18n'

/** Signed in + allow-listed → app; signed in but 403 from /me → Access denied; else → /login (§7.6). */
export function ProtectedRoute() {
  const isAuthenticated = useIsAuthenticated()
  const me = useMe(isAuthenticated)
  const queryClient = useQueryClient()
  const denied = me.error instanceof ApiError && me.error.status === 403

  // No longer allowed: drop the saved ledger and everything loaded from it (/me stays, holding the 403).
  useEffect(() => {
    if (!denied) return
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
    clearPersistedCache()
  }, [denied, queryClient])

  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (denied) return <AccessDeniedPage />
  if (me.isPending) {
    return (
      <main className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-muted-foreground">{ui.common.loading}</p>
      </main>
    )
  }
  // With a saved copy the app stays usable while the API is unreachable; each page shows its own state.
  if (me.isError && !me.data) {
    return (
      <main className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-destructive">{ui.api.unreachable(me.error.message)}</p>
      </main>
    )
  }
  return <Outlet />
}
