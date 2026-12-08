import Decimal from 'decimal.js'
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { useMonthlySummary } from '@/lib/api/summary'
import { formatMoney } from '@/lib/money'
import type { Period } from '@/lib/period'
import { ui } from '@/lib/i18n'

type Point = { month: number; name: string; income: number; expense: number; incomeLabel: string; expenseLabel: string; net: Decimal }

const SERIES = [
  { key: 'income', label: ui.common.types.Income, color: 'var(--income)' },
  { key: 'expense', label: ui.common.types.Expense, color: 'var(--expense)' },
] as const

const compact = new Intl.NumberFormat(ui.locale, { notation: 'compact', maximumFractionDigits: 1 })
const monthName = (month: number, style: 'short' | 'long') => new Date(2000, month - 1, 1).toLocaleDateString(ui.locale, { month: style })

function PointTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: unknown }[] }) {
  const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined
  if (!point) return null
  return (
    <div className="grid gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-md tabular-nums">
      <div className="font-medium">{monthName(point.month, 'long')}</div>
      {SERIES.map((s) => (
        <div key={s.key} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
          <span className="text-muted-foreground">{s.label}</span>
          <span className="ml-auto pl-3">{point[`${s.key}Label`]}</span>
        </div>
      ))}
      <div className="flex border-t pt-1">
        <span className="text-muted-foreground">{ui.common.net}</span>
        <span className="ml-auto pl-3">{formatMoney(point.net, { signed: true })}</span>
      </div>
    </div>
  )
}

/**
 * Income and expense for each period of the selected month's year (one money axis, two series). The selected month
 * is marked; clicking a month moves Stats to it.
 */
export function YearTrend({ period, onPick }: { period: Period; onPick: (month: number) => void }) {
  const { data: months } = useMonthlySummary(period.year, true)
  const points: Point[] = (months ?? []).map((m) => ({
    month: m.month, name: monthName(m.month, 'short'),
    income: Number(m.income), expense: Number(m.expense),
    incomeLabel: formatMoney(m.income), expenseLabel: formatMoney(m.expense), net: new Decimal(m.income).minus(m.expense),
  }))

  return (
    <Card className="gap-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] text-muted-foreground">{ui.stats.trendTitle(period.year)}</span>
          <span className="text-xs text-muted-foreground">{ui.stats.trendHint}</span>
        </div>
        {/* Legend: identity never rests on line color alone. */}
        <div className="flex gap-3 text-xs">
          {SERIES.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {!months ? (
        <Skeleton className="h-[260px] w-full" />
      ) : (
        <ChartContainer config={{}} className="aspect-auto h-[260px] w-full">
          <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} accessibilityLayer
            onClick={(state) => state.activeLabel && onPick(points.find((p) => p.name === state.activeLabel)?.month ?? period.month)}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => `฿${compact.format(v)}`} />
            <ReferenceLine x={monthName(period.month, 'short')} stroke="var(--border)" strokeWidth={8} strokeOpacity={0.6} />
            <ChartTooltip content={PointTooltip} />
            {SERIES.map((s) => (
              <Line key={s.key} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={2}
                dot={false} activeDot={{ r: 4 }} isAnimationActive={false} className="cursor-pointer" />
            ))}
          </LineChart>
        </ChartContainer>
      )}
    </Card>
  )
}
