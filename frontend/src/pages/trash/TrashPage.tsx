import { useState } from 'react'
import { InfoIcon, RotateCcwIcon } from 'lucide-react'
import { toast } from 'sonner'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAccounts } from '@/lib/api/accounts'
import { useCategories } from '@/lib/api/categories'
import { useMe } from '@/lib/api/me'
import { useRestoreTransaction, useTrash } from '@/lib/api/transactions'
import { ui } from '@/lib/i18n'
import { formatMoney, signedAmount } from '@/lib/money'
import { shortDate, shortDateTime } from '@/lib/period'
import { cn } from '@/lib/utils'
import { TransactionIcon } from '@/pages/transactions/DailyList'
import { transactionLabel } from '@/pages/transactions/label'
import { daysLeft } from './trash'

/** Phone: what · amount · restore, with the dates on a line below. */
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1.5fr)_120px_minmax(0,1fr)_130px_110px]'

/** §4 Trash: deleted transactions for 30 days, each with Restore. */
export function TrashPage() {
  const { data: rows, isPending } = useTrash()
  const trashDays = useMe().data?.trashDays ?? 30
  const lookups = {
    accounts: new Map((useAccounts().data ?? []).map((a) => [a.id, a])),
    categories: new Map((useCategories().data ?? []).map((c) => [c.id, c])),
  }
  const restore = useRestoreTransaction()
  const [now] = useState(() => new Date())

  return (
    <>
      <PageHeader title={ui.trash.title} />

      <PageBody>
        {isPending ? <Skeleton className="h-40 w-full rounded-xl" /> : !rows?.length ? (
          <Card className="items-center py-12 text-center">
            <p className="max-w-md text-sm text-muted-foreground">{ui.trash.empty}</p>
          </Card>
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className={cn(COLUMNS, 'px-4 py-2.5 text-[13px] text-muted-foreground max-md:hidden')}>
              <span>{ui.trash.columns.what}</span><span>{ui.trash.columns.date}</span>
              <span>{ui.trash.columns.deleted}</span><span className="text-right">{ui.trash.columns.amount}</span><span />
            </div>
            {rows.map((t) => {
              const { account, category, isTransfer, title } = transactionLabel(t, lookups)
              const deletedAtUtc = t.deletedAtUtc ?? ''
              const detail = [isTransfer ? ui.common.types.Transfer : account, t.fee && ui.trash.withFee(formatMoney(t.fee)), t.note]
              const [shown, tone] = signedAmount(t.type, t.amount)
              return (
                <div key={t.id} className={cn(COLUMNS, 'items-center border-t px-4 py-2.5')}>
                  <span className="flex min-w-0 items-center gap-3">
                    <TransactionIcon category={category} />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">{title}</span>
                      <span className="truncate text-[13px] text-muted-foreground">{detail.filter(Boolean).join(' · ')}</span>
                    </span>
                  </span>
                  <span className="text-[13px] tabular-nums max-md:hidden">{shortDate(t.date)}</span>
                  <span className="flex min-w-0 flex-col text-[13px] max-md:order-last max-md:col-span-3 max-md:flex-row max-md:gap-2 max-md:pl-11">
                    <span className="tabular-nums">{shortDateTime(deletedAtUtc)}</span>
                    <span className="truncate text-muted-foreground">{ui.trash.goesIn(daysLeft(deletedAtUtc, trashDays, now))}</span>
                  </span>
                  <span className={cn('text-right text-sm font-semibold tabular-nums', tone)}>{shown}</span>
                  <Button variant="outline" size="sm" className="justify-self-end" disabled={restore.isPending}
                    aria-label={ui.trash.restoreLabel(title, shown)}
                    onClick={() => restore.mutate(t.id, { onSuccess: () => toast.success(ui.trash.restored) })}>
                    <RotateCcwIcon /> {ui.trash.restore}
                  </Button>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl border border-dashed px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{ui.trash.hint(trashDays)}</span>
        </div>
      </PageBody>
    </>
  )
}
