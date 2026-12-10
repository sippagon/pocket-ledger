import { useState, type ReactNode } from 'react'
import Decimal from 'decimal.js'
import { toast } from 'sonner'
import { CategoryIcon } from '@/components/CategoryIcon'
import { MonthStepper } from '@/components/MonthStepper'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useCategories, type Category } from '@/lib/api/categories'
import { useBudgets, useSaveBudgets, type Budget } from '@/lib/api/planning'
import { useTransactions } from '@/lib/api/transactions'
import { ui } from '@/lib/i18n'
import { formatMoney, isMoneyInput } from '@/lib/money'
import { periodLabel } from '@/lib/period'
import { usePeriod } from '@/lib/usePeriod'
import { useShortcuts } from '@/lib/useShortcuts'
import { cn } from '@/lib/utils'
import { categoryTotals } from '@/pages/stats/stats'
import { SplitDialog } from './SplitDialog'

/** Share of the budget at which a row turns amber. */
const WARN_AT = 80
const TOTAL = 'total'
/** Phone: name · spent · budget, with the progress bar on its own line below. */
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_auto_104px] gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_120px_130px]'

/** §3.2 budgets: one monthly amount per expense category plus a total, the same every month, against the selected month. */
export function BudgetsPage() {
  const { period, shift } = usePeriod()
  const budgets = useBudgets().data
  const categories = useCategories().data
  const { data: transactions, isPending } = useTransactions(period.from, period.to)
  useShortcuts({ ArrowLeft: () => shift(-1), ArrowRight: () => shift(1) })

  return (
    <>
      <PageHeader title={ui.budgets.title}>
        <MonthStepper label={periodLabel(period)} onPrevious={() => shift(-1)} onNext={() => shift(1)} />
      </PageHeader>
      <PageBody>
        {!budgets || !categories || isPending
          ? <Skeleton className="h-64 w-full rounded-xl" />
          // Keyed by the saved set, so the inputs start over from what the server has after each save.
          : <BudgetTable key={JSON.stringify(budgets)} budgets={budgets} categories={categories}
            spent={categoryTotals(transactions ?? [], 'Expense')} />}
      </PageBody>
    </>
  )
}

function BudgetTable({ budgets, categories, spent }: {
  budgets: Budget[]; categories: Category[]; spent: ReturnType<typeof categoryTotals>
}) {
  const save = useSaveBudgets()
  const saved = Object.fromEntries(budgets.map((b) => [b.categoryId ?? TOTAL, b.amount]))
  const [amounts, setAmounts] = useState<Record<string, string>>(saved)
  const spentBy = new Map(spent.categories.map((c) => [c.categoryId, c.total]))
  // Archived categories stay listed while they have a budget or spending this month.
  const rows = categories
    .filter((c) => c.kind === 'Expense' && (!c.isArchived || c.id in saved || spentBy.has(c.id)))
    .toSorted((a, b) => a.sortOrder - b.sortOrder)

  const entered = Object.entries(amounts).filter(([, v]) => v.trim() !== '')
  const valid = entered.every(([, v]) => isMoneyInput(v) && Number(v) > 0)
  // Invalid input counts as a change (Save stays off through `valid`); Decimal would throw on it.
  const changed = entered.length !== budgets.length
    || entered.some(([k, v]) => !saved[k] || !isMoneyInput(v) || !new Decimal(saved[k]).eq(v))
  const set = (key: string, value: string) => setAmounts((a) => ({ ...a, [key]: value.trim() }))
  const [splitting, setSplitting] = useState(false)
  const total = amounts[TOTAL] ?? ''
  const canSplit = isMoneyInput(total) && Number(total) > 0

  const submit = () => save.mutate(
    entered.map(([key, amount]) => ({ categoryId: key === TOTAL ? null : key, amount })),
    { onSuccess: () => toast.success(ui.budgets.saved) },
  )

  return (
    <>
      <Card className="gap-0 py-0">
        <BudgetRow label={ui.budgets.total} hint={ui.budgets.totalHint} spent={spent.total} value={amounts[TOTAL] ?? ''}
          onChange={(v) => set(TOTAL, v)} strong />
      </Card>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className={cn(COLUMNS, 'px-4 py-2.5 text-[13px] text-muted-foreground max-md:hidden')}>
          <span>{ui.budgets.columns.category}</span><span>{ui.budgets.columns.progress}</span>
          <span className="text-right">{ui.budgets.columns.spent}</span><span className="text-right">{ui.budgets.columns.budget}</span>
        </div>
        {rows.map((c) => (
          <BudgetRow key={c.id} label={c.name} icon={<CategoryIcon icon={c.icon} color={c.color} />}
            spent={spentBy.get(c.id) ?? new Decimal(0)} value={amounts[c.id] ?? ''} onChange={(v) => set(c.id, v)} />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{ui.budgets.hint}</p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" disabled={!canSplit} title={canSplit ? undefined : ui.budgets.splitNeedsTotal}
            onClick={() => setSplitting(true)}>{ui.budgets.split}</Button>
          <Button disabled={!changed || !valid || save.isPending} onClick={submit}>{ui.common.save}</Button>
        </div>
      </div>

      {splitting && (
        <SplitDialog total={total} categories={rows.filter((c) => !c.isArchived)} amounts={amounts} onClose={() => setSplitting(false)}
          onApply={(split) => {
            setAmounts((a) => ({ ...a, ...split }))
            setSplitting(false)
          }} />
      )}
    </>
  )
}

function BudgetRow({ label, hint, icon, spent, value, onChange, strong }: {
  label: string; hint?: string; icon?: ReactNode; spent: Decimal; value: string; onChange: (v: string) => void; strong?: boolean
}) {
  const budget = isMoneyInput(value) && Number(value) > 0 ? new Decimal(value) : null
  const used = budget ? spent.div(budget).times(100) : null
  const over = !!budget && spent.gt(budget)
  const level = !used ? null : over ? 'over' : used.gte(WARN_AT) ? 'warn' : 'ok'

  return (
    <div className={cn(COLUMNS, 'items-center border-t px-4 py-3 first:border-t-0',
      strong && 'py-4')}>
      <span className="flex min-w-0 items-center gap-2.5">
        {icon}
        <span className="flex min-w-0 flex-col">
          <span className={cn('truncate text-sm', strong ? 'font-semibold' : 'font-medium')}>{label}</span>
          {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
        </span>
      </span>
      <span className="flex flex-col gap-1.5 max-md:order-last max-md:col-span-3">
        {budget && used ? (
          <>
            <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={ui.budgets.used(label)}
              aria-valuenow={Math.round(used.toNumber())} aria-valuemin={0} aria-valuemax={100}>
              <span className={cn('block h-full rounded-full', { over: 'bg-negative', warn: 'bg-warning', ok: 'bg-primary' }[level!])}
                style={{ width: `${Math.min(100, used.toNumber())}%` }} />
            </span>
            <span className={cn('text-xs tabular-nums', { over: 'text-negative', warn: 'text-warning', ok: 'text-muted-foreground' }[level!])}>
              {over ? ui.budgets.over(formatMoney(spent.minus(budget))) : ui.budgets.left(formatMoney(budget.minus(spent)), used.toFixed(0))}
            </span>
          </>
        ) : <span className="text-xs text-muted-foreground">{ui.budgets.none}</span>}
      </span>
      <span className="text-right text-sm font-medium tabular-nums">{formatMoney(spent)}</span>
      <Input inputMode="decimal" placeholder="—" value={value} aria-label={ui.budgets.amountFor(label)}
        aria-invalid={value !== '' && !budget} onChange={(e) => onChange(e.target.value)} className="ml-auto h-9 w-full text-right tabular-nums md:h-8 md:w-[120px]" />
    </div>
  )
}
