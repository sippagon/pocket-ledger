import { Button } from '@/components/ui/button'
import { useMe } from '@/lib/api/me'
import { signOut } from '@/lib/auth/msal'

/** M0 placeholder: proves sign-in + allow-listed GET /api/me. Replaced by the app shell in M1. */
export function HomePage() {
  const { data: me } = useMe()
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4">
      <p className="text-sm">
        Signed in as <strong>{me?.name}</strong> ({me?.email})
      </p>
      <Button variant="outline" onClick={() => signOut()}>Sign out</Button>
    </main>
  )
}
