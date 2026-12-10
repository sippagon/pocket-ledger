import { useState } from 'react'
import { Card } from '@/components/ui/card'
import type { DayOfWeek } from '@/lib/api/me'
import type { Transaction } from '@/lib/api/transactions'
import { formatMoney } from '@/lib/money'
import { fromIsoDate, toIsoDate, type Period } from '@/lib/period'
import { cn } from '@/lib/utils'
import { TransactionRow, type Lookups, type RowActions } from './DailyList'
import { groupByDay } from './days'
import { ui } from '@/lib/i18n'

// Sunday first, like Date.getDay(); 2 Jan 2000 was a Sunday.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(2000, 0, 2 + i).toLocaleDateString(ui.locale, { weekday: 'short' }))

function datesIn(p: Period): string[] {
  const dates: string[] = []
  for (const d = fromIsoDate(p.from); toIsoDate(d) <= p.to; d.setDate(d.getDate() + 1)) dates.push(toIsoDate(d))
  return dates
}

/**
 * §9.4 S2 Calendar tab: the period as a 7-column grid from the week start; each day shows its income and expense.
 * Clicking a day lists its transactions below. The parent remounts it per period, which resets the selection.
 */
export function CalendarView({ period, rows, today, weekStart, actions, ...lookups }:
  { period: Period; rows: Transaction[]; today: string; weekStart: DayOfWeek; actions: RowActions } & Lookups) {
  const dates = datesIn(period)
  const [selected, setSelected] = useState<string | null>(dates.includes(today) ? today : null)
  const byDate = new Map(groupByDay(rows).map((d) => [d.date, d]))
  const first = weekStart === 'Monday' ? 1 : 0
  const blanks = (fromIsoDate(period.from).getDay() - first + 7) % 7
  const day = selected ? byDate.get(selected) : undefined

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-7 overflow-hidden rounded-xl border bg-card" role="grid" aria-label={ui.transactions.calendar}>
        {[...WEEKDAYS.slice(first), ...WEEKDAYS.slice(0, first)].map((w) => (
          <div key={w} role="columnheader" className="border-b bg-muted px-1 py-2 text-center text-xs font-medium text-muted-foreground md:px-3 md:text-left">{w}</div>
        ))}
        {Array.from({ length: blanks }, (_, i) => <div key={`blank-${i}`} className="border-b border-l first:border-l-0" />)}
        {dates.map((date, i) => {
          const totals = byDate.get(date)
          const label = fromIsoDate(date)
          return (
            <button key={date} type="button" role="gridcell" aria-selected={date === selected} onClick={() => setSelected(date)}
              aria-label={`${label.toLocaleDateString(ui.locale, { weekday: 'long', day: 'numeric', month: 'long' })}${totals ? `, ${ui.common.transactions(totals.rows.length)}` : ''}`}
              className={cn('flex min-h-14 flex-col items-start gap-1 border-b border-l p-1.5 text-left hover:bg-muted/60 md:min-h-[84px] md:p-2',
                (blanks + i) % 7 === 0 && 'border-l-0',
                date === selected && 'bg-muted',
                date === today && 'outline-2 -outline-offset-2 outline-foreground')}>
              <span className="text-sm font-medium tabular-nums">
                {label.getDate()}
                {(label.getDate() === 1 || i === 0) && (
                  <span className="ml-1 text-xs font-normal text-muted-foreground">{label.toLocaleDateString(ui.locale, { month: 'short' })}</span>
                )}
              </span>
              {totals && totals.incomeCount > 0 && <span className="text-xs text-income tabular-nums max-md:hidden">{formatMoney(totals.income, { signed: true })}</span>}
              {totals && totals.expenseCount > 0 && <span className="text-xs text-expense tabular-nums max-md:hidden">{formatMoney(totals.expense.neg())}</span>}
              {/* Phone: amounts don't fit a seventh of the width; dots show the day has income or expense. */}
              {totals && (
                <span className="flex gap-1 md:hidden" aria-hidden>
                  {totals.incomeCount > 0 && <span className="size-1.5 rounded-full bg-income" />}
                  {totals.expenseCount > 0 && <span className="size-1.5 rounded-full bg-expense" />}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {selected && (
        <Card className="gap-0 overflow-hidden py-0">
          <h2 className="bg-muted px-4 py-2.5 text-sm font-medium">
            {fromIsoDate(selected).toLocaleDateString(ui.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </h2>
          {day
            ? day.rows.map((t) => <TransactionRow key={t.id} txn={t} actions={actions} {...lookups} />)
            : <p className="border-t px-4 py-6 text-center text-sm text-muted-foreground">{ui.transactions.noneOnDay}</p>}
        </Card>
      )}
    </div>
  )
}
