import { useState } from 'react'
import { InfoIcon, MoreHorizontalIcon, PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { CategoryIcon } from '@/components/CategoryIcon'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useAccounts } from '@/lib/api/accounts'
import { useCategories } from '@/lib/api/categories'
import { useDeleteRecurring, useRecurring, type RecurringRule } from '@/lib/api/planning'
import { ui } from '@/lib/i18n'
import { signedAmount } from '@/lib/money'
import { shortDate } from '@/lib/period'
import { cn } from '@/lib/utils'
import { TransferIcon } from '@/pages/transactions/DailyList'
import { TransactionSheet, type SheetRequest } from '@/pages/transactions/TransactionSheet'

/** Phone: what · amount · menu, with schedule and next date on a line below. */
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_auto_32px] gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_150px_130px_32px]'

const scheduleText = (r: RecurringRule) => [
  ui.recurring.schedule(r.interval, ui.recurring.units[r.frequency](r.interval)),
  ui.recurring.from(shortDate(r.startDate)),
  r.endDate && ui.recurring.until(shortDate(r.endDate)),
].filter(Boolean).join(' · ')

/** §3.2 recurring transactions: the rules; the add panel edits them (a new transaction set to repeat makes one too). */
export function RecurringPage() {
  const { data: rules, isPending } = useRecurring()
  const accounts = useAccounts().data ?? []
  const categories = useCategories().data ?? []
  const remove = useDeleteRecurring()
  const [sheet, setSheet] = useState<SheetRequest | null>(null)
  const [deleting, setDeleting] = useState<RecurringRule | null>(null)
  const accountById = new Map(accounts.map((a) => [a.id, a]))
  const categoryById = new Map(categories.map((c) => [c.id, c]))

  return (
    <>
      <PageHeader title={ui.recurring.title}>
        <Button onClick={() => setSheet({ repeat: 'Monthly' })}><PlusIcon /> {ui.recurring.add}</Button>
      </PageHeader>

      <PageBody>
        {isPending ? <Skeleton className="h-40 w-full rounded-xl" /> : !rules?.length ? (
          <Card className="items-center gap-3 py-12 text-center">
            <p className="max-w-md text-sm text-muted-foreground">{ui.recurring.empty}</p>
            <Button onClick={() => setSheet({ repeat: 'Monthly' })}><PlusIcon /> {ui.recurring.add}</Button>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className={cn(COLUMNS, 'px-4 py-2.5 text-[13px] text-muted-foreground max-md:hidden')}>
              <span>{ui.recurring.columns.what}</span><span>{ui.recurring.columns.schedule}</span>
              <span>{ui.recurring.columns.next}</span><span className="text-right">{ui.recurring.columns.amount}</span><span />
            </div>
            {rules.map((r) => {
              const account = accountById.get(r.accountId)
              const to = r.toAccountId ? accountById.get(r.toAccountId) : undefined
              const category = r.categoryId ? categoryById.get(r.categoryId) : undefined
              const title = r.type === 'Transfer' ? `${account?.name ?? '—'} → ${to?.name ?? '—'}` : category?.name ?? '—'
              // B4: the server skips it while something it uses is archived.
              const paused = r.nextDate && [account, to, category].some((x) => x?.isArchived)
              const [shown, tone] = signedAmount(r.type, r.amount)
              return (
                <div key={r.id} className={cn(COLUMNS, 'items-center border-t px-4 py-2.5',
                  !r.nextDate && 'opacity-60')}>
                  <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => setSheet({ rule: r })}>
                    {category
                      ? <CategoryIcon icon={category.icon} color={category.color} className="size-8" />
                      : <TransferIcon />}
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">{title}</span>
                      <span className="truncate text-[13px] text-muted-foreground">{[r.type === 'Transfer' ? null : account?.name, r.note].filter(Boolean).join(' · ')}</span>
                    </span>
                  </button>
                  <span className="text-[13px] text-muted-foreground max-md:order-last max-md:col-span-2 max-md:pl-11">{scheduleText(r)}</span>
                  <span className="text-[13px] tabular-nums max-md:order-last max-md:justify-self-end">
                    {!r.nextDate ? <Badge variant="secondary">{ui.recurring.ended}</Badge>
                      : paused ? <span className="text-warning">{ui.recurring.paused}</span> : shortDate(r.nextDate)}
                  </span>
                  <span className={cn('text-right text-sm font-semibold tabular-nums', tone)}>{shown}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={ui.masterData.actionsFor(title)}>
                        <MoreHorizontalIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setSheet({ rule: r })}>{ui.common.edit}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(r)}>{ui.common.delete}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl border border-dashed px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{ui.recurring.hint}</span>
        </div>
      </PageBody>

      <TransactionSheet request={sheet} onClose={() => setSheet(null)} accounts={accounts} categories={categories} />

      <ConfirmDialog open={!!deleting} destructive title={ui.recurring.deleteTitle} description={ui.recurring.deleteText}
        confirmLabel={ui.common.delete} onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => toast.success(ui.recurring.deleted) })} />
    </>
  )
}
