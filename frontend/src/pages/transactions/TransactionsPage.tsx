import { useEffect, useRef, useState } from 'react'
import { PlusIcon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { MonthStepper } from '@/components/MonthStepper'
import { PageHeader } from '@/components/layout/AppShell'
import { SummaryCard } from '@/components/SummaryCard'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAccounts } from '@/lib/api/accounts'
import { useCategories } from '@/lib/api/categories'
import { useMe } from '@/lib/api/me'
import {
  useDeleteTransaction, useRestoreTransaction, useTransactions, type Transaction, type TransactionType,
} from '@/lib/api/transactions'
import { formatMoney } from '@/lib/money'
import { ledgerNow, periodContaining, periodLabel, shiftPeriod } from '@/lib/period'
import { plural } from '@/lib/utils'
import { DailyList, type RowActions } from './DailyList'
import { groupByDay, totals } from './days'
import { TransactionSheet, type SheetRequest } from './TransactionSheet'

export function TransactionsPage() {
  const startDay = useMe().data?.settings.monthStartDay ?? 1
  const today = ledgerNow().date
  const [period, setPeriod] = useState(() => periodContaining(today, startDay))
  const [search, setSearch] = useState('')
  const [type, setType] = useState<TransactionType | 'all'>('all')
  const [accountId, setAccountId] = useState('all')
  const [sheet, setSheet] = useState<SheetRequest | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const remove = useDeleteTransaction()
  const restore = useRestoreTransaction()
  const searchBox = useRef<HTMLInputElement>(null)

  const { data: transactions, isPending } = useTransactions(period.from, period.to)
  const accounts = useAccounts().data ?? []
  const categories = useCategories().data ?? []
  const accountById = new Map(accounts.map((a) => [a.id, a]))
  const categoryById = new Map(categories.map((c) => [c.id, c]))

  // Filters are local: a period is at most a few hundred rows.
  const query = search.trim().toLowerCase()
  const rows = (transactions ?? []).filter((t) =>
    (type === 'all' || t.type === type)
    && (accountId === 'all' || t.accountId === accountId || t.toAccountId === accountId)
    && (!query || (t.note ?? '').toLowerCase().includes(query)))
  const sum = totals(rows)
  const net = sum.income.minus(sum.expense)

  const shift = (months: number) => setPeriod((p) => shiftPeriod(p, months, startDay))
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
    onSuccess: () => toast.success('Moved to Trash', { action: { label: 'Undo', onClick: () => restore.mutate(t.id) } }),
  })

  // §9.4 keyboard: N new · / search · ←/→ previous/next month. Ignored while typing or with a dialog open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input, textarea, select, [contenteditable]')) return
      if (document.querySelector('[role=dialog], [role=alertdialog], [role=menu]')) return
      const actions: Record<string, () => void> = {
        n: () => setSheet({}),
        '/': () => searchBox.current?.focus(),
        ArrowLeft: () => setPeriod((p) => shiftPeriod(p, -1, startDay)),
        ArrowRight: () => setPeriod((p) => shiftPeriod(p, 1, startDay)),
      }
      const action = actions[e.key]
      if (action) {
        e.preventDefault()
        action()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [startDay])

  return (
    <>
      <PageHeader title="Transactions">
        <MonthStepper label={periodLabel(period)} onPrevious={() => shift(-1)} onNext={() => shift(1)} />
        <Button onClick={() => setSheet({})} aria-keyshortcuts="N"><PlusIcon /> Add transaction</Button>
      </PageHeader>

      <main className="flex w-full flex-col gap-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value="daily">
            <TabsList>
              <TabsTrigger value="daily">Daily</TabsTrigger>
              <TabsTrigger value="calendar" disabled title="Coming in M4">Calendar</TabsTrigger>
              <TabsTrigger value="monthly" disabled title="Coming in M4">Monthly</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap gap-2">
            <div className="relative w-[220px]">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input ref={searchBox} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes…"
                aria-label="Search notes" aria-keyshortcuts="/" className="pl-9" />
            </div>
            <Select value={type} onValueChange={(v) => setType(v as TransactionType | 'all')}>
              <SelectTrigger aria-label="Type" className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="Expense">Expense</SelectItem>
                <SelectItem value="Income">Income</SelectItem>
                <SelectItem value="Transfer">Transfer</SelectItem>
              </SelectContent>
            </Select>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger aria-label="Account" className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All accounts</SelectItem>
                {accounts.filter((a) => !a.isArchived || a.id === accountId).map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <SummaryCard label="Income" value={formatMoney(sum.income)} hint={plural(sum.incomeCount, 'transaction')} className="text-income" />
          <SummaryCard label="Expense" value={formatMoney(sum.expense)} hint={plural(sum.expenseCount, 'transaction')} className="text-expense" />
          <SummaryCard label="Net" value={formatMoney(net, { signed: true })} hint="Income − expense · transfers excluded"
            className={net.isNegative() ? 'text-negative' : 'text-positive'} />
        </div>

        {isPending ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : rows.length === 0 ? (
          <Card className="items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {transactions?.length ? 'No transactions match the filters.' : 'No transactions this month.'}
            </p>
            {!transactions?.length && <Button onClick={() => setSheet({})}><PlusIcon /> Add transaction</Button>}
          </Card>
        ) : (
          <DailyList key={period.from} days={groupByDay(rows)} today={today} actions={actions}
            accounts={accountById} categories={categoryById} />
        )}
      </main>

      <TransactionSheet request={sheet} onClose={() => setSheet(null)} accounts={accounts} categories={categories} />

      <ConfirmDialog open={!!deleting} destructive title="Delete this transaction?"
        description={deleting?.fee ? 'It and its transfer fee move to Trash. You can undo right after.' : 'It moves to Trash. You can undo right after.'}
        confirmLabel="Delete" onClose={() => setDeleting(null)} onConfirm={() => deleting && trash(deleting)} />
    </>
  )
}
