import Decimal from 'decimal.js'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { MonthSummary } from '@/lib/api/summary'
import { formatMoney } from '@/lib/money'
import { fromIsoDate } from '@/lib/period'
import { cn } from '@/lib/utils'
import { ui } from '@/lib/i18n'

const short = (date: string) => fromIsoDate(date).toLocaleDateString(ui.locale, { day: 'numeric', month: 'short' })
const monthName = (month: number) => new Date(2000, month - 1, 1).toLocaleDateString(ui.locale, { month: 'long' })

/** §9.4 S2 Monthly tab: the year's 12 periods. Clicking a row opens that month on the Daily tab. */
export function MonthlyView({ months, today, showDates, onOpen }:
  { months: MonthSummary[]; today: string; showDates: boolean; onOpen: (month: number) => void }) {

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table className="tabular-nums">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{ui.transactions.period}</TableHead>
            <TableHead className="text-right">{ui.common.types.Income}</TableHead>
            <TableHead className="text-right">{ui.common.types.Expense}</TableHead>
            <TableHead className="text-right">{ui.common.net}</TableHead>
            <TableHead className="pr-4 text-right">{ui.nav.transactions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {months.map((m) => {
            const current = today >= m.from && today <= m.to
            const net = new Decimal(m.income).minus(m.expense)
            return (
              <TableRow key={m.month} className={cn('cursor-pointer', m.count === 0 && 'text-muted-foreground')}
                onClick={() => onOpen(m.month)} onKeyDown={(e) => e.key === 'Enter' && onOpen(m.month)} tabIndex={0}
                aria-label={ui.transactions.openMonth(monthName(m.month))}>
                <TableCell className={cn('pl-4', current && 'font-semibold')}>
                  {monthName(m.month)}
                  {showDates && <span className="ml-2 text-xs font-normal text-muted-foreground">{short(m.from)} – {short(m.to)}</span>}
                </TableCell>
                <TableCell className="text-right text-income">{formatMoney(m.income)}</TableCell>
                <TableCell className="text-right text-expense">{formatMoney(m.expense)}</TableCell>
                <TableCell className={cn('text-right', net.isNegative() ? 'text-negative' : 'text-positive')}>
                  {formatMoney(net, { signed: true })}
                </TableCell>
                <TableCell className="pr-4 text-right">{m.count}</TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
