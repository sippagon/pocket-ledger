import { MsalProvider } from '@azure/msal-react'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { msalInstance } from '@/lib/auth/msal'
import { ThemeProvider } from '@/lib/theme'
import { AccountsPage } from '@/pages/accounts/AccountsPage'
import { CategoriesPage } from '@/pages/categories/CategoriesPage'
import { LoginPage } from '@/pages/LoginPage'
import { PlaceholderPage } from '@/pages/PlaceholderPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TransactionsPage } from '@/pages/transactions/TransactionsPage'

// Recharts is about a quarter of the bundle and only Stats uses it.
const StatsPage = lazy(() => import('@/pages/stats/StatsPage').then((m) => ({ default: m.StatsPage })))

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    // Failed saves show a toast unless the screen handles the error itself (meta.handlesErrors).
    onError: (error, _vars, _ctx, mutation) => {
      if (!mutation.meta?.handlesErrors) toast.error(error.message)
    },
    // One save can change several lists (a transaction moves balances and category totals), so every
    // save, failed ones included, refetches what is on screen. /me is left out: useUpdateSettings writes it
    // from the PUT response.
    onSettled: () => queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' }),
  }),
  defaultOptions: {
    queries: {
      // Retry transient failures (cold start), never auth or validation errors.
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 3,
      // Saves already invalidate (above); this only spares refetches when switching pages or tabs.
      staleTime: 30_000,
    },
  },
})

export default function App() {
  return (
    <ThemeProvider>
      <MsalProvider instance={msalInstance}>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route element={<AppShell />}>
                    <Route path="/" element={<TransactionsPage />} />
                    <Route path="/stats" element={<Suspense><StatsPage /></Suspense>} />
                    <Route path="/accounts" element={<AccountsPage />} />
                    <Route path="/categories" element={<CategoriesPage />} />
                    <Route path="/import" element={<PlaceholderPage title="Import / Export" milestone="M5" />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
            <Toaster />
          </TooltipProvider>
        </QueryClientProvider>
      </MsalProvider>
    </ThemeProvider>
  )
}
