import type { ReactNode } from 'react'
import { BrandMark } from '@/components/BrandMark'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Card, CardContent } from '@/components/ui/card'

/** Centered card on a muted page, shared by Login and Access denied (§9.4 S1/S1b). */
export function AuthLayout({ children, footer, wide = false }: { children: ReactNode; footer: ReactNode; wide?: boolean }) {
  return (
    <main className="relative flex min-h-svh items-center justify-center bg-muted px-4 py-12 dark:bg-background">
      <ThemeToggle className="absolute top-5 right-5" />
      <div className={`flex w-full flex-col gap-6 ${wide ? 'max-w-[440px]' : 'max-w-[400px]'}`}>
        <div className="flex items-center justify-center gap-2.5">
          <BrandMark />
        </div>
        <Card>
          <CardContent className="flex flex-col gap-6 p-8">{children}</CardContent>
        </Card>
        <p className="text-center text-xs text-muted-foreground">{footer}</p>
      </div>
    </main>
  )
}
