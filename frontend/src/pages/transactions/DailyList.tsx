import { useState } from 'react'
import { ArrowLeftRightIcon, ChevronRightIcon, ChevronsDownUpIcon, ChevronsUpDownIcon, MoreHorizontalIcon } from 'lucide-react'
import { CategoryIcon } from '@/components/CategoryIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Account } from '@/lib/api/accounts'
import type { Category } from '@/lib/api/categories'
import type { Transaction } from '@/lib/api/transactions'
import { formatMoney, signedAmount } from '@/lib/money'
import { fromIsoDate } from '@/lib/period'
import { cn } from '@/lib/utils'
import type { Day } from './days'
import { transactionLabel } from './label'
import { ui } from '@/lib/i18n'

export type Lookups = { accounts: Map<string, Account>; categories: Map<string, Category> }

export type RowActions = {
  onEdit: (t: Transaction) => void
  onDuplicate: (t: Transaction) => void
  onDelete: (t: Transaction) => void
}

const weekday = (date: string) => fromIsoDate(date).toLocaleDateString(ui.locale, { weekday: 'long' })
const monthYear = (date: string) => fromIsoDate(date).toLocaleDateString(ui.locale, { month: 'short', year: 'numeric' })

/**
 * Collapsible days (§9.1): today open, the rest closed. The parent remounts it per period, which resets the state.
 */
export function DailyList({ days, today, actions, ...lookups }: { days: Day[]; today: string; actions: RowActions } & Lookups) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const isOpen = (date: string) => open[date] ?? date === today
  const openCount = days.filter((d) => isOpen(d.date)).length
  const allOpen = openCount === days.length

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-3 py-2 pr-2 pl-4">
        <span className="text-[13px] text-muted-foreground">{ui.transactions.dayCount(days.length, openCount)}</span>
        <Button variant="outline" size="sm" className="ml-auto"
          onClick={() => setOpen(Object.fromEntries(days.map((d) => [d.date, !allOpen])))}>
          {allOpen ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
          {allOpen ? ui.transactions.collapseAll : ui.transactions.expandAll}
        </Button>
      </div>

      {days.map((day) => {
        const expanded = isOpen(day.date)
        return (
          <section key={day.date}>
            <button type="button" aria-expanded={expanded} onClick={() => setOpen({ ...open, [day.date]: !expanded })}
              className="flex w-full items-center gap-3 border-t bg-muted py-2.5 pr-2 pl-4 text-left">
              <ChevronRightIcon className={cn('size-4 text-muted-foreground transition-transform', expanded && 'rotate-90')} aria-hidden />
              <span className="w-[26px] text-lg font-semibold tabular-nums">{day.date.slice(8)}</span>
              <span className="text-[13px] text-muted-foreground">
                {weekday(day.date)}<span className="max-md:hidden"> · {monthYear(day.date)}</span>
              </span>
              {day.date === today && <Badge>{ui.common.today}</Badge>}
              {!expanded && <span className="text-xs text-muted-foreground max-md:hidden">· {ui.common.transactions(day.rows.length)}</span>}
              {/* Phone: income above expense, so both fit beside the date. */}
              <span className="ml-auto flex items-end gap-x-3 max-md:flex-col md:items-center">
                <span className="text-[13px] text-income tabular-nums">
                  {day.incomeCount > 0 && formatMoney(day.income, { signed: true })}
                </span>
                <span className="text-right text-[13px] text-expense tabular-nums md:min-w-[90px]">
                  {day.expenseCount > 0 && formatMoney(day.expense.neg())}
                </span>
              </span>
              <span className="w-7 shrink-0" aria-hidden />
            </button>
            {expanded && day.rows.map((t) => <TransactionRow key={t.id} txn={t} actions={actions} {...lookups} />)}
          </section>
        )
      })}
    </div>
  )
}

/** Stands in for a category icon on transfers. */
/** The row's icon: the category's chip, or the transfer arrows. */
export function TransactionIcon({ category }: { category?: Category }) {
  return category ? <CategoryIcon icon={category.icon} color={category.color} className="size-8" /> : <TransferIcon />
}

export function TransferIcon() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
      <ArrowLeftRightIcon className="size-4" aria-hidden />
    </span>
  )
}

/** One transaction row (§9.4 S2), shared by the Daily list and the Calendar's day panel. */
export function TransactionRow({ txn, actions, accounts, categories }: { txn: Transaction; actions: RowActions } & Lookups) {
  const { account, category, isTransfer, title } = transactionLabel(txn, { accounts, categories })
  const note = isTransfer ? [ui.common.types.Transfer, txn.note].filter(Boolean).join(' · ') : txn.note
  const [shown, tone] = signedAmount(txn.type, txn.amount)
  const time = txn.time.slice(0, 5)
  const syncing = txn.pending && <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" title={ui.transactions.syncing} />

  // Clicking the row edits too; the ⋯ menu holds Edit, Duplicate and Delete. Pending rows have no version yet.
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_32px] items-center gap-2 border-t pr-2 hover:bg-muted/60">
    <button type="button" disabled={txn.pending} onClick={() => actions.onEdit(txn)}
      aria-label={ui.transactions.row(title, shown, !!txn.pending)}
      className="grid w-full grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 py-2.5 pl-4 text-left disabled:cursor-default md:grid-cols-[36px_minmax(0,1.4fr)_minmax(0,1fr)_64px_140px]">
      <TransactionIcon category={category} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{title}</span>
        {/* Phone: the account column folds into this line, as the time does under the amount. */}
        <span className="truncate text-[13px] text-muted-foreground empty:hidden">
          {!isTransfer && <span className="md:hidden">{note ? `${account} · ` : account}</span>}{note}
        </span>
      </span>
      <span className="max-md:hidden"><Badge variant="outline" className="max-w-full truncate">{account}</Badge></span>
      <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums max-md:hidden">
        {time}{syncing}
      </span>
      <span className="flex flex-col items-end">
        <span className={cn('text-right text-sm font-semibold tabular-nums', tone)}>{shown}</span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums md:hidden">{time}{syncing}</span>
      </span>
    </button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" disabled={txn.pending}
          aria-label={ui.transactions.rowActions(title, shown)}>
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => actions.onEdit(txn)}>{ui.common.edit}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.onDuplicate(txn)}>{ui.transactions.duplicate}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(txn)}>{ui.common.delete}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    </div>
  )
}
