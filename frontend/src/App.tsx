import { MsalProvider } from '@azure/msal-react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api/client'
import { msalInstance } from '@/lib/auth/msal'
import { ThemeProvider } from '@/lib/theme'
import { LoginPage } from '@/pages/LoginPage'
import { PlaceholderPage } from '@/pages/PlaceholderPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Retry transient failures (cold start), never auth or validation errors.
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 3,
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
                    <Route path="/" element={<PlaceholderPage title="Transactions" milestone="M3" />} />
                    <Route path="/stats" element={<PlaceholderPage title="Stats" milestone="M4" />} />
                    <Route path="/accounts" element={<PlaceholderPage title="Accounts" milestone="M2" />} />
                    <Route path="/categories" element={<PlaceholderPage title="Categories" milestone="M2" />} />
                    <Route path="/import" element={<PlaceholderPage title="Import / Export" milestone="M5" />} />
                    <Route path="/settings" element={<PlaceholderPage title="Settings" milestone="M4" />} />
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
