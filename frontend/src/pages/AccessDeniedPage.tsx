import { useState } from 'react'
import { LogOutIcon, ShieldXIcon } from 'lucide-react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { getAccount, signIn, signOut } from '@/lib/auth/msal'
import { initials } from '@/lib/utils'

export function AccessDeniedPage() {
  const account = getAccount()
  // For personal accounts localAccountId is the object ID the API checks.
  const oid = (account?.idTokenClaims?.oid as string | undefined) ?? account?.localAccountId ?? ''
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(oid)
    setCopied(true)
  }

  return (
    <AuthLayout wide footer="Ask the owner to add your object ID, or sign in with an allowed account.">
      <div className="flex flex-col items-center gap-1.5 text-center">
        <div className="mb-1.5 flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ShieldXIcon className="size-[22px]" aria-hidden />
        </div>
        <h1 className="text-[22px] font-semibold tracking-tight">Access denied</h1>
        <p className="text-sm text-muted-foreground">You're signed in, but this account isn't on the allow-list.</p>
      </div>

      <div className="flex items-center gap-3 rounded-lg border px-3.5 py-3">
        <Avatar>
          <AvatarFallback>{initials(account?.name)}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-medium">{account?.name}</span>
          <span className="truncate text-[13px] text-muted-foreground">{account?.username}</span>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3">
        <span className="text-[13px] font-semibold text-destructive">API returned 403 · object ID not allowed</span>
        <span className="text-[13px] leading-relaxed">
          If this is your account, add its object ID to <code className="font-mono text-xs">Auth:AllowedObjectIds</code> in
          the API settings, then sign in again.
        </span>
        <div className="flex items-center gap-2 rounded-md border bg-card py-1.5 pr-1.5 pl-2.5">
          <code className="flex-1 truncate font-mono text-xs text-muted-foreground">{oid}</code>
          <Button size="sm" variant="outline" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
        </div>
      </div>

      <div className="flex gap-2.5">
        <Button variant="outline" className="h-10 flex-1" onClick={() => signIn()}>Use another account</Button>
        <Button className="h-10 flex-1" onClick={() => signOut()}>
          <LogOutIcon aria-hidden /> Sign out
        </Button>
      </div>
    </AuthLayout>
  )
}
