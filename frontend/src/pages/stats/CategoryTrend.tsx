import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Category, CategoryKind } from '@/lib/api/categories'
import { useCategoryTrend } from '@/lib/api/summary'
import { themedColor } from '@/lib/categories'
import { ui } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import type { Period } from '@/lib/period'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { moneyTick, monthName, TOP_CATEGORIES } from './chart'
import { average, OTHER, stackTrend } from './trend'

const RANGES = [6, 12]

/**
 * §3.2 trends: each category's spending (or income) over the last 6 or 12 periods, stacked per month. Picking a
 * category in the legend shows it alone with its monthly average; clicking a month opens it.
 */
export function CategoryTrend({ period, kind, categories, onPick }: {
  period: Period; kind: CategoryKind; categories: Map<string, Category>; onPick: (year: number, month: number) => void
}) {
  const [months, setMonths] = useState(6)
  const [focus, setFocus] = useState<string | null>(null)
  const dark = useTheme().resolvedTheme === 'dark'
  const { data: periods } = useCategoryTrend(period.year, period.month, months, kind)

  const { ids, rows } = stackTrend(periods ?? [], TOP_CATEGORIES)
  const series = ids.map((id) => {
    const c = categories.get(id)
    return { id, name: id === OTHER ? ui.stats.otherCategories : c?.name ?? '—', fill: c ? themedColor(c.color, dark) : 'var(--muted-foreground)' }
  })
  const focused = series.find((s) => s.id === focus && s.id !== OTHER)
  const data = (periods ?? []).map((p, i) => ({ ...rows[i], name: monthName(p.month), year: p.year, month: p.month }))
  const avg = focused && periods ? average(periods, focused.id) : null

  return (
    <Card className="gap-4 p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] text-muted-foreground">{ui.stats.trendByCategory(ui.common.types[kind], months)}</span>
          <span className="text-xs text-muted-foreground">
            {focused && avg ? ui.stats.averageOf(focused.name, formatMoney(avg)) : ui.stats.trendByCategoryHint}
          </span>
        </div>
        <ToggleGroup type="single" value={String(months)} onValueChange={(v) => v && setMonths(Number(v))} aria-label={ui.stats.range}
          spacing={1} className="grid grid-cols-2 rounded-lg bg-muted p-[3px]">
          {RANGES.map((r) => (
            <ToggleGroupItem key={r} value={String(r)} className="h-8 rounded-md px-3 data-[state=on]:bg-background data-[state=on]:font-semibold data-[state=on]:shadow-sm">
              {ui.stats.months(r)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* Legend: also the way to show one category alone. */}
      <div className="flex flex-wrap gap-1.5 text-xs" role="group" aria-label={ui.stats.legend}>
        {series.map((s) => (
          <button key={s.id} type="button" disabled={s.id === OTHER} aria-pressed={focused?.id === s.id}
            onClick={() => setFocus(focused?.id === s.id ? null : s.id)}
            className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1 disabled:cursor-default',
              focused?.id === s.id && 'border-foreground font-medium', focused && focused.id !== s.id && 'opacity-50')}>
            <span className="size-2 rounded-full" style={{ backgroundColor: s.fill }} aria-hidden />
            {s.name}
          </button>
        ))}
      </div>

      {!periods ? <Skeleton className="h-[260px] w-full" /> : (
        <ChartContainer config={{}} className="aspect-auto h-[260px] w-full">
          <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} accessibilityLayer
            onClick={(state) => {
              const row = data[Number(state?.activeTooltipIndex)]
              if (row) onPick(row.year, row.month)
            }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={moneyTick} />
            <ChartTooltip cursor={{ fill: 'var(--muted)' }} content={({ active, payload, label }) => active && payload?.length ? (
              <div className="grid gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-md tabular-nums">
                <div className="font-medium">{label}</div>
                {payload.filter((p) => Number(p.value) > 0).toReversed().map((p) => {
                  const s = series.find((x) => x.id === p.dataKey)
                  return (
                    <div key={String(p.dataKey)} className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ backgroundColor: s?.fill }} aria-hidden />
                      <span className="text-muted-foreground">{s?.name}</span>
                      <span className="ml-auto pl-3">{formatMoney(String(p.value))}</span>
                    </div>
                  )
                })}
              </div>
            ) : null} />
            {(focused ? [focused] : series).map((s) => (
              <Bar key={s.id} dataKey={s.id} name={s.name} stackId="total" fill={s.fill} isAnimationActive={false} className="cursor-pointer" />
            ))}
            {avg && <ReferenceLine y={avg.toNumber()} stroke="var(--foreground)" strokeDasharray="4 4" />}
          </BarChart>
        </ChartContainer>
      )}
    </Card>
  )
}
