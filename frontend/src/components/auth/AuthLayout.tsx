import type { ReactNode } from 'react'
import { WalletIcon } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'

/** Centered card on a muted page, shared by Login and Access denied (§9.4 S1/S1b). */
export function AuthLayout({ children, footer, wide = false }: { children: ReactNode; footer: ReactNode; wide?: boolean }) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted px-4 py-12 dark:bg-background">
      <div className={`flex w-full flex-col gap-6 ${wide ? 'max-w-[440px]' : 'max-w-[400px]'}`}>
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <WalletIcon className="size-[18px]" aria-hidden />
          </div>
          <span className="text-lg font-semibold tracking-tight">Pocket Ledger</span>
        </div>
        <Card>
          <CardContent className="flex flex-col gap-6 p-8">{children}</CardContent>
        </Card>
        <p className="text-center text-xs text-muted-foreground">{footer}</p>
      </div>
    </main>
  )
}
