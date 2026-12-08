import { useState } from 'react'
import { useIsAuthenticated } from '@azure/msal-react'
import { Loader2Icon } from 'lucide-react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { signIn } from '@/lib/auth/msal'
import { ui } from '@/lib/i18n'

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
    <AuthLayout footer={ui.login.footer(import.meta.env.VITE_APP_VERSION ?? 'dev')}>
      <div className="flex flex-col gap-1.5 text-center">
        <h1 className="text-[22px] font-semibold tracking-tight">{ui.login.title}</h1>
        <p className="text-sm text-muted-foreground">{ui.login.subtitle}</p>
      </div>
      {params.has('expired') && (
        <Alert>
          <AlertDescription>{ui.login.expired}</AlertDescription>
        </Alert>
      )}
      <Button variant="outline" className="h-11 gap-3" onClick={onSignIn} disabled={redirecting}>
        {redirecting ? <Loader2Icon className="animate-spin" aria-hidden /> : <MicrosoftLogo />}
        {redirecting ? ui.login.signingIn : ui.login.signIn}
      </Button>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {ui.login.privateApp}
        <span className="h-px flex-1 bg-border" />
      </div>
      <p className="text-center text-[13px] leading-relaxed text-muted-foreground">
        {ui.login.allowList}
      </p>
    </AuthLayout>
  )
}
