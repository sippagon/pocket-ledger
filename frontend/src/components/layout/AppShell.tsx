import type { ReactNode } from 'react'
import { Outlet } from 'react-router-dom'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/layout/AppSidebar'
import { cn } from '@/lib/utils'

export function AppShell() {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <Outlet />
      </SidebarInset>
    </SidebarProvider>
  )
}

/**
 * Thin header inside the inset: sidebar toggle · title · page actions (§9.2). On a phone the toggle opens the
 * drawer and actions that don't fit wrap onto a second row.
 */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-2">
      <SidebarTrigger className="-ml-1 max-md:size-11" />
      <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4 max-md:hidden" />
      <h1 className="text-base font-semibold">{title}</h1>
      <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
    </header>
  )
}

/** The page's content under PageHeader: one place for its padding and spacing (tighter on a phone). */
export function PageBody({ className, children }: { className?: string; children: ReactNode }) {
  return <main className={cn('flex w-full flex-col gap-4 p-4 md:gap-5 md:p-6', className)}>{children}</main>
}
