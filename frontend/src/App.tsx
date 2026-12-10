import { MsalProvider } from '@azure/msal-react'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { lazy, Suspense, useMemo, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { toast } from 'sonner'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { persistOptions } from '@/lib/api/cache'
import { ApiError } from '@/lib/api/client'
import { getAccount, msalInstance } from '@/lib/auth/msal'
import { ThemeProvider } from '@/lib/theme'
import { AccountsPage } from '@/pages/accounts/AccountsPage'
import { BudgetsPage } from '@/pages/budgets/BudgetsPage'
import { CategoriesPage } from '@/pages/categories/CategoriesPage'
import { LoginPage } from '@/pages/LoginPage'
import { RecurringPage } from '@/pages/recurring/RecurringPage'
import { ImportExportPage } from '@/pages/import/ImportExportPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { TransactionsPage } from '@/pages/transactions/TransactionsPage'
import { TrashPage } from '@/pages/trash/TrashPage'

// Recharts is about a quarter of the bundle and only Stats uses it.
const StatsPage = lazy(() => import('@/pages/stats/StatsPage').then((m) => ({ default: m.StatsPage })))

const queryClient = new QueryClient({
  // Access removed mid-session: any 403 re-asks /me, whose 403 shows Access denied and drops the saved ledger.
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (error instanceof ApiError && error.status === 403 && query.queryKey[0] !== 'me') {
        void queryClient.invalidateQueries({ queryKey: ['me'] })
      }
    },
  }),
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
        <QueryProvider>
          <TooltipProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route element={<AppShell />}>
                    <Route path="/" element={<TransactionsPage />} />
                    <Route path="/stats" element={<Suspense><StatsPage /></Suspense>} />
                    <Route path="/budgets" element={<BudgetsPage />} />
                    <Route path="/accounts" element={<AccountsPage />} />
                    <Route path="/recurring" element={<RecurringPage />} />
                    <Route path="/categories" element={<CategoriesPage />} />
                    <Route path="/import" element={<ImportExportPage />} />
                    <Route path="/trash" element={<TrashPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
            <Toaster />
          </TooltipProvider>
        </QueryProvider>
      </MsalProvider>
    </ThemeProvider>
  )
}

async function refreshAfterRestore() {
  const restored = queryClient.getQueryCache().getAll().some((q) => q.queryKey[0] !== 'me')
  await queryClient.invalidateQueries({ queryKey: ['me'] })
  if (restored) await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' })
}

/** Saves the query cache only once signed in: the account is known before the first render (sign-in is a full
 * redirect), and restoring with no account would throw the saved copy away on the way through /login. */
function QueryProvider({ children }: { children: ReactNode }) {
  const accountId = getAccount()?.homeAccountId
  const options = useMemo(() => accountId && persistOptions(accountId), [accountId])
  if (!options) return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return (
    // /me is never stale on its own (lib/api/me.ts); a restored copy is checked again: access, settings, and the
    // housekeeping it runs (old Trash out, due recurring transactions in). Restored lists may have loaded before that
    // finished, so they refetch once it has.
    <PersistQueryClientProvider client={queryClient} persistOptions={options} onSuccess={refreshAfterRestore}>
      {children}
    </PersistQueryClientProvider>
  )
}
