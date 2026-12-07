import { useState } from 'react'
import { useIsAuthenticated } from '@azure/msal-react'
import { Loader2Icon } from 'lucide-react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { signIn } from '@/lib/auth/msal'

function MicrosoftLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden>
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  )
}

export function LoginPage() {
  const isAuthenticated = useIsAuthenticated()
  const [params] = useSearchParams()
  const [redirecting, setRedirecting] = useState(false)

  if (isAuthenticated && !params.has('expired')) return <Navigate to="/" replace />

  const onSignIn = () => {
    setRedirecting(true)
    signIn().catch(() => setRedirecting(false))
  }

  return (
    <AuthLayout footer={`Secured by Microsoft Entra ID · v${import.meta.env.VITE_APP_VERSION ?? 'dev'}`}>
      <div className="flex flex-col gap-1.5 text-center">
        <h1 className="text-[22px] font-semibold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">Sign in to log and review your spending.</p>
      </div>
      {params.has('expired') && (
        <Alert>
          <AlertDescription>Your session expired. Sign in again to continue.</AlertDescription>
        </Alert>
      )}
      <Button variant="outline" className="h-11 gap-3" onClick={onSignIn} disabled={redirecting}>
        {redirecting ? <Loader2Icon className="animate-spin" aria-hidden /> : <MicrosoftLogo />}
        {redirecting ? 'Signing in…' : 'Sign in with Microsoft'}
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        Private app
        <span className="h-px flex-1 bg-border" />
      </div>
      <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
        Only personal Microsoft accounts on the allow-list can open this ledger.
      </p>
    </AuthLayout>
  )
}
