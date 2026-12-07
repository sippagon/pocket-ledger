import { useIsAuthenticated } from '@azure/msal-react'
import { Navigate, Outlet } from 'react-router-dom'
import { ApiError } from '@/lib/api/client'
import { useMe } from '@/lib/api/me'
import { AccessDeniedPage } from '@/pages/AccessDeniedPage'

/** Signed in + allow-listed → app; signed in but 403 from /me → Access denied; else → /login (§7.6). */
export function ProtectedRoute() {
  const isAuthenticated = useIsAuthenticated()
  const me = useMe(isAuthenticated)

  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (me.error instanceof ApiError && me.error.status === 403) return <AccessDeniedPage />
  if (me.isPending) {
    return (
      <main className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    )
  }
  if (me.isError) {
    return (
      <main className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-destructive">Couldn't reach the API: {me.error.message}</p>
      </main>
    )
  }
  return <Outlet />
}
