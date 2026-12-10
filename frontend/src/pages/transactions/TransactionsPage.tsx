import { useRef, useState } from 'react'
import { PlusIcon, SearchIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { MonthStepper } from '@/components/MonthStepper'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { SummaryCard } from '@/components/SummaryCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAccounts } from '@/lib/api/accounts'
import { useCategories } from '@/lib/api/categories'
import { useMe } from '@/lib/api/me'
import { useMonthlySummary } from '@/lib/api/summary'
import {
  PAGE_LIMIT, useDeleteTransaction, useRestoreTransaction, useTransactions, type Transaction, type TransactionType,
} from '@/lib/api/transactions'
import { formatMoney, sumMoney } from '@/lib/money'
import { ledgerNow, periodLabel, periodOf, shortDate } from '@/lib/period'
import { usePeriod } from '@/lib/usePeriod'
import { useShortcuts } from '@/lib/useShortcuts'
import { CalendarView } from './CalendarView'
import { DailyList, type RowActions } from './DailyList'
import { groupByDay, totals } from './days'
import { MonthlyView } from './MonthlyView'
import { amountMatches, NO_FILTERS, rangeOf, type MoreFilterValues } from './filters'
import { MoreFilters } from './MoreFilters'
import { TransactionSheet, type SheetRequest } from './TransactionSheet'
import { ui } from '@/lib/i18n'

type Tab = 'daily' | 'calendar' | 'monthly'

export function TransactionsPage() {
  const weekStart = useMe().data?.settings.weekStart ?? 'Monday'
  const today = ledgerNow().date
  // ?category= comes from a Stats drill-down (§9.4 S4); ?month= is shared with Stats through usePeriod.
  const { period, startDay, params, setParam, goTo, shift: shiftMonths } = usePeriod()
  const categoryId = params.get('category')
  const [tab, setTab] = useState<Tab>('daily')
  const [more, setMore] = useState<MoreFilterValues>(NO_FILTERS)
  // A date range replaces the month: the list spans it, so only the Daily view applies and the stepper steps aside.
  const range = rangeOf(more)
  const view: Tab = range ? 'daily' : tab
  const yearly = view === 'monthly'
  const [search, setSearch] = useState('')
  const [type, setType] = useState<TransactionType | 'all'>('all')
  const [accountId, setAccountId] = useState('all')
  const [sheet, setSheet] = useState<SheetRequest | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const remove = useDeleteTransaction()
  const restore = useRestoreTransaction()
  const searchBox = useRef<HTMLInputElement>(null)

  const span = range ?? period
  const { data: transactions, isPending } = useTransactions(span.from, span.to, !yearly)
  const amountOk = amountMatches(more)
  const { data: months } = useMonthlySummary(period.year, yearly)
  const accounts = useAccounts().data ?? []
  const categories = useCategories().data ?? []
  const accountById = new Map(accounts.map((a) => [a.id, a]))
  const categoryById = new Map(categories.map((c) => [c.id, c]))

  // Filters are local: a period is at most a few hundred rows.
  const query = search.trim().toLowerCase()
  const rows = (transactions ?? []).filter((t) =>
    (type === 'all' || t.type === type)
    && (!categoryId || t.categoryId === categoryId)
    && (accountId === 'all' || t.accountId === accountId || t.toAccountId === accountId)
    && (!query || (t.note ?? '').toLowerCase().includes(query))
    && amountOk(t))
  const sum = totals(rows)
  // The Monthly tab shows the year: cards total its 12 periods and the stepper moves by year.
  const income = yearly ? sumMoney((months ?? []).map((m) => m.income)) : sum.income
  const expense = yearly ? sumMoney((months ?? []).map((m) => m.expense)) : sum.expense
  const net = income.minus(expense)
  const hint = (count: number) => (yearly ? ui.common.year(period.year) : ui.common.transactions(count))
  const category = categoryId ? categoryById.get(categoryId) : undefined

  const shift = (direction: number) => shiftMonths(direction * (yearly ? 12 : 1))
  const actions: RowActions = {
    onEdit: (t) => setSheet({ transaction: t }),
    onDuplicate: (t) => {
      const now = ledgerNow()
      setSheet({ template: { ...t, date: now.date, time: now.time } })
    },
    onDelete: setDeleting,
  }
  // Delete moves it to Trash (a transfer takes its fee along); Undo restores both.
  const trash = (t: Transaction) => remove.mutate({ id: t.id, version: t.version }, {
    onSuccess: () => toast.success(ui.transactions.movedToTrash, { action: { label: ui.common.undo, onClick: () => restore.mutate(t.id) } }),
  })

  useShortcuts({
    n: () => setSheet({}),
    '/': () => searchBox.current?.focus(),
    ArrowLeft: () => !range && shift(-1),
    ArrowRight: () => !range && shift(1),
  })


  return (
    <>
      <PageHeader title={ui.transactions.title}>
        {range ? (
          <Badge variant="secondary" className="h-9 gap-1.5 rounded-lg pr-1 text-sm font-normal tabular-nums">
            {shortDate(range.from)} – {shortDate(range.to)}
            <Button variant="ghost" size="icon" className="size-6" aria-label={ui.transactions.clearRange}
              onClick={() => setMore({ ...more, from: '', to: '' })}>
              <XIcon />
            </Button>
          </Badge>
        ) : (
          <MonthStepper label={yearly ? String(period.year) : periodLabel(period)} unit={yearly ? 'year' : 'month'}
            onPrevious={() => shift(-1)} onNext={() => shift(1)} />
        )}
        {/* Phone: the same button floats at the bottom right as an icon (§9.4 phone layout). */}
        <Button onClick={() => setSheet({})} aria-keyshortcuts="N"
          className="max-md:fixed max-md:right-4 max-md:bottom-6 max-md:z-20 max-md:size-14 max-md:rounded-2xl max-md:shadow-lg max-md:[&_svg]:size-6">
          <PlusIcon /> <span className="max-md:sr-only">{ui.transactions.add}</span>
        </Button>
      </PageHeader>

      <PageBody className="max-md:pb-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={view} onValueChange={(t) => setTab(t as Tab)} className="max-md:w-full">
            <TabsList className="max-md:w-full">
              {(['daily', 'calendar', 'monthly'] as const).map((v) => (
                <TabsTrigger key={v} value={v} disabled={!!range && v !== 'daily'}>{ui.transactions.tabs[v]}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {!yearly && <div className="flex flex-wrap items-center gap-2 max-md:w-full">
            {category && (
              <Badge variant="secondary" className="h-9 gap-1.5 rounded-lg pr-1 text-sm font-normal">
                {ui.transactions.categoryFilter(category.name)}
                <Button variant="ghost" size="icon" className="size-6" aria-label={ui.transactions.clearCategory} onClick={() => setParam('category', null)}>
                  <XIcon />
                </Button>
              </Badge>
            )}
            <div className="relative w-full md:w-[220px]">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input ref={searchBox} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={ui.transactions.searchPlaceholder}
                aria-label={ui.transactions.search} aria-keyshortcuts="/" className="pl-9" />
            </div>
            <Select value={type} onValueChange={(v) => setType(v as TransactionType | 'all')}>
              <SelectTrigger aria-label={ui.transactions.type} className="max-md:flex-1 md:w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{ui.transactions.allTypes}</SelectItem>
                {(['Expense', 'Income', 'Transfer'] as const).map((v) => <SelectItem key={v} value={v}>{ui.common.types[v]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger aria-label={ui.transactions.account} className="max-md:flex-1 md:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{ui.transactions.allAccounts}</SelectItem>
                {accounts.filter((a) => !a.isArchived || a.id === accountId).map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <MoreFilters value={more} onChange={setMore} />
          </div>}
        </div>

        <div className="grid grid-cols-3 gap-2 md:gap-4">
          <SummaryCard label={ui.common.types.Income} value={formatMoney(income)} hint={hint(sum.incomeCount)} className="text-income" />
          <SummaryCard label={ui.common.types.Expense} value={formatMoney(expense)} hint={hint(sum.expenseCount)} className="text-expense" />
          <SummaryCard label={ui.common.net} value={formatMoney(net, { signed: true })} hint={ui.transactions.netHint}
            className={net.isNegative() ? 'text-negative' : 'text-positive'} />
        </div>

        {range && transactions?.length === PAGE_LIMIT && (
          <p className="text-[13px] text-warning">{ui.transactions.rangeCapped(PAGE_LIMIT)}</p>
        )}

        {(yearly ? !months : isPending) ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : yearly ? (
          <MonthlyView months={months!} today={today} showDates={startDay !== 1}
            onOpen={(month) => { goTo(periodOf(period.year, month, startDay)); setTab('daily') }} />
        ) : view === 'calendar' ? (
          <CalendarView key={period.from} period={period} rows={rows} today={today} weekStart={weekStart}
            actions={actions} accounts={accountById} categories={categoryById} />
        ) : rows.length === 0 ? (
          <Card className="items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {transactions?.length ? ui.transactions.noMatch : range ? ui.transactions.noneInRange : ui.transactions.noneThisMonth}
            </p>
            {!transactions?.length && <Button onClick={() => setSheet({})}><PlusIcon /> {ui.transactions.add}</Button>}
          </Card>
        ) : (
          <DailyList key={span.from} days={groupByDay(rows)} today={today} actions={actions}
            accounts={accountById} categories={categoryById} />
        )}
      </PageBody>

      <TransactionSheet request={sheet} onClose={() => setSheet(null)} accounts={accounts} categories={categories} />

      <ConfirmDialog open={!!deleting} destructive title={ui.transactions.deleteTitle}
        description={deleting?.fee ? ui.transactions.deleteWithFeeText : ui.transactions.deleteText}
        confirmLabel={ui.common.delete} onClose={() => setDeleting(null)} onConfirm={() => deleting && trash(deleting)} />
    </>
  )
}
