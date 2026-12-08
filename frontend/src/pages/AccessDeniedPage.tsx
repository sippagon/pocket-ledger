import { LogOutIcon, ShieldXIcon } from 'lucide-react'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { CopyButton } from '@/components/CopyButton'
import { UserIdentity } from '@/components/UserIdentity'
import { Button } from '@/components/ui/button'
import { getAccount, signIn, signOut } from '@/lib/auth/msal'
import { ui } from '@/lib/i18n'

export function AccessDeniedPage() {
  const account = getAccount()
  // For personal accounts localAccountId is the object ID the API checks.
  const oid = (account?.idTokenClaims?.oid as string | undefined) ?? account?.localAccountId ?? ''

  return (
    <AuthLayout wide footer={ui.accessDenied.footer}>
      <div className="flex flex-col items-center gap-1.5 text-center">
        <div className="mb-1.5 flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ShieldXIcon className="size-[22px]" aria-hidden />
        </div>
        <h1 className="text-[22px] font-semibold tracking-tight">{ui.accessDenied.title}</h1>
        <p className="text-sm text-muted-foreground">{ui.accessDenied.subtitle}</p>
      </div>

      <div className="flex rounded-lg border px-3.5 py-3">
        <UserIdentity name={account?.name} email={account?.username} />
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3">
        <span className="text-[13px] font-semibold text-destructive">{ui.accessDenied.apiAnswer}</span>
        <span className="text-[13px] leading-relaxed">
          {ui.accessDenied.addIdBefore} <code className="font-mono text-xs">Auth:AllowedObjectIds</code> {ui.accessDenied.addIdAfter}
        </span>
        <div className="flex items-center gap-2 rounded-md border bg-card py-1.5 pr-1.5 pl-2.5">
          <code className="flex-1 truncate font-mono text-xs text-muted-foreground">{oid}</code>
          <CopyButton value={oid} />
        </div>
      </div>

      <div className="flex gap-2.5">
        <Button variant="outline" className="h-10 flex-1" onClick={() => signIn()}>{ui.accessDenied.otherAccount}</Button>
        <Button className="h-10 flex-1" onClick={() => signOut()}>
          <LogOutIcon aria-hidden /> {ui.common.signOut}
        </Button>
      </div>
    </AuthLayout>
  )
}
