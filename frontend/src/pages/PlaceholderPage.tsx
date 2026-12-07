import { PageHeader } from '@/components/layout/AppShell'

/** Stand-in for screens built in later milestones. */
export function PlaceholderPage({ title, milestone }: { title: string; milestone: string }) {
  return (
    <>
      <PageHeader title={title} />
      <main className="flex flex-1 items-center justify-center p-6">
        <p className="text-sm text-muted-foreground">
          {title} arrives in {milestone}.
        </p>
      </main>
    </>
  )
}
