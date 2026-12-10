import { useState } from 'react'
import { ChartBarIcon, ChartPieIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Bar, BarChart, Cell, LabelList, Pie, PieChart, XAxis, YAxis, type PieLabelRenderProps } from 'recharts'
import { CategoryIcon } from '@/components/CategoryIcon'
import { MonthStepper } from '@/components/MonthStepper'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { Card } from '@/components/ui/card'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useCategories, type CategoryKind } from '@/lib/api/categories'
import { useTransactions } from '@/lib/api/transactions'
import { themedColor } from '@/lib/categories'
import { formatMoney, sumMoney } from '@/lib/money'
import { monthKey, periodLabel, periodOf } from '@/lib/period'
import { useTheme } from '@/lib/theme'
import { usePeriod } from '@/lib/usePeriod'
import { useShortcuts } from '@/lib/useShortcuts'
import { TOP_CATEGORIES } from './chart'
import { categoryTotals } from './stats'
import { CategoryTrend } from './CategoryTrend'
import { YearTrend } from './YearTrend'
import { ui } from '@/lib/i18n'


type Slice = { key: string; name: string; value: number; label: string; share: string; fill: string }

type Chart = 'donut' | 'bar'
const CHARTS = [{ value: 'donut', icon: ChartPieIcon }, { value: 'bar', icon: ChartBarIcon }] as const

/** Outside label for a slice: name over share, in text colors rather than the slice color. */
function sliceLabel({ x, y, textAnchor, payload }: PieLabelRenderProps) {
  const slice = payload as Slice | undefined
  if (x == null || y == null || !slice) return null
  return (
    <text x={x} y={y} textAnchor={textAnchor} dominantBaseline="central" fontSize={12}>
      <tspan x={x} dy="-0.6em" className="fill-foreground">{slice.name}</tspan>
      <tspan x={x} dy="1.2em" className="fill-muted-foreground tabular-nums">{slice.share}</tspan>
    </text>
  )
}

/** Shared by both charts: category, amount and share of the total. */
function sliceTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: unknown }[] }) {
  const slice = active ? (payload?.[0]?.payload as Slice | undefined) : undefined
  return slice ? (
    <div className="rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium">{slice.name}</div>
      <div className="text-muted-foreground tabular-nums">{slice.label} · {slice.share}</div>
    </div>
  ) : null
}

export function StatsPage() {
  const { period, startDay, goTo, shift } = usePeriod()
  const [kind, setKind] = useState<CategoryKind>('Expense')
  const [chart, setChart] = useState<Chart>('donut')
  const navigate = useNavigate()
  const dark = useTheme().resolvedTheme === 'dark'

  const { data: transactions, isPending } = useTransactions(period.from, period.to)
  const categoryById = new Map((useCategories().data ?? []).map((c) => [c.id, c]))
  const { total, categories } = categoryTotals(transactions ?? [], kind)

  useShortcuts({ ArrowLeft: () => shift(-1), ArrowRight: () => shift(1) })
  const open = (categoryId: string) => navigate(`/?month=${monthKey(period)}&category=${categoryId}`)

  const ranked = categories.map((c) => {
    const category = categoryById.get(c.categoryId)
    return { ...c, category, name: category?.name ?? '—', fill: category ? themedColor(category.color, dark) : 'var(--muted-foreground)' }
  })
  const rest = ranked.slice(TOP_CATEGORIES)
  const slices: Slice[] = ranked.slice(0, TOP_CATEGORIES).map((c) => ({
    key: c.categoryId, name: c.name, value: c.total.toNumber(), label: formatMoney(c.total), share: `${c.share.toFixed(1)}%`, fill: c.fill,
  }))
  if (rest.length > 0) {
    const otherTotal = sumMoney(rest.map((c) => c.total))
    slices.push({
      key: 'other', name: ui.stats.other(rest.length), value: otherTotal.toNumber(), label: formatMoney(otherTotal),
      share: `${sumMoney(rest.map((c) => c.share)).toFixed(1)}%`, fill: 'var(--muted-foreground)',
    })
  }
  const openSlice = (index: number) => slices[index].key !== 'other' && open(slices[index].key)

  return (
    <>
      <PageHeader title={ui.stats.title}>
        <MonthStepper label={periodLabel(period)} onPrevious={() => shift(-1)} onNext={() => shift(1)} />
      </PageHeader>

      <PageBody>
        <YearTrend period={period} onPick={(month) => goTo(periodOf(period.year, month, startDay))} />

        {/* The month by category: chart and table side by side at one height; the table scrolls. Below lg they stack. */}
        <div className="grid gap-4 md:gap-5 lg:h-[460px] lg:grid-cols-2">
          <Card className="min-h-0 gap-3 p-4 max-lg:h-[420px] md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Tabs value={kind} onValueChange={(k) => setKind(k as CategoryKind)}>
                <TabsList>
                  <TabsTrigger value="Expense">{ui.common.types.Expense}</TabsTrigger>
                  <TabsTrigger value="Income">{ui.common.types.Income}</TabsTrigger>
                </TabsList>
              </Tabs>
              <ToggleGroup type="single" value={chart} onValueChange={(v) => v && setChart(v as Chart)} aria-label={ui.stats.chartType}
                spacing={1} className="grid grid-cols-2 rounded-lg bg-muted p-[3px]">
                {CHARTS.map(({ value, icon: Icon }) => (
                  <ToggleGroupItem key={value} value={value} className="h-8 gap-1.5 rounded-md px-3 data-[state=on]:bg-background data-[state=on]:font-semibold data-[state=on]:shadow-sm">
                    <Icon aria-hidden /> {ui.stats.charts[value]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <p className="text-[13px] text-muted-foreground">
              {ui.stats.totalOf(kind, periodLabel(period))}{' '}
              <span className="font-semibold text-foreground tabular-nums">{formatMoney(total)}</span>
              {' '}{ui.stats.totalSuffix(categories.length)}
            </p>

            <div className="min-h-0 flex-1">
              {isPending ? (
                <Skeleton className="size-full" />
              ) : categories.length === 0 ? (
                <p className="flex size-full items-center justify-center text-sm text-muted-foreground">{ui.stats.nothingIn(kind, periodLabel(period))}</p>
              ) : chart === 'donut' ? (
                <ChartContainer config={{}} className="aspect-auto size-full">
                  <PieChart accessibilityLayer>
                    <ChartTooltip content={sliceTooltip} />
                    {/* Labels name each slice with its share, so the donut never relies on color alone. */}
                    <Pie data={slices} dataKey="value" nameKey="name" innerRadius="42%" outerRadius="66%" stroke="var(--card)"
                      strokeWidth={2} isAnimationActive={false} label={sliceLabel} labelLine
                      onClick={(_, index) => openSlice(index)} className="cursor-pointer" />
                  </PieChart>
                </ChartContainer>
              ) : (
                // Ranked bars compare categories more exactly than slices; values are labeled at the bar ends.
                <ChartContainer config={{}} className="aspect-auto size-full">
                  <BarChart data={slices} layout="vertical" margin={{ top: 4, right: 104, bottom: 4, left: 0 }} accessibilityLayer>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" width={140} tickLine={false} axisLine={false} />
                    <ChartTooltip cursor={false} content={sliceTooltip} />
                    <Bar dataKey="value" maxBarSize={22} radius={[0, 4, 4, 0]} isAnimationActive={false}
                      onClick={(_, index) => openSlice(index)} className="cursor-pointer">
                      {slices.map((s) => <Cell key={s.key} fill={s.fill} />)}
                      <LabelList dataKey="label" position="right" className="fill-foreground tabular-nums" fontSize={12} />
                    </Bar>
                  </BarChart>
                </ChartContainer>
              )}
            </div>
          </Card>

          <Card className="min-h-0 gap-0 overflow-hidden py-0 max-lg:max-h-[460px]">
            {/* A plain <table> (not the shadcn wrapper) so the header can stick while the rows scroll. */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              <table className="w-full text-sm tabular-nums">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow>
                    <TableHead className="pl-4">{ui.stats.category}</TableHead>
                    <TableHead className="text-right">{ui.stats.share}</TableHead>
                    <TableHead className="text-right">{ui.stats.amount}</TableHead>
                    <TableHead className="pr-4 text-right max-md:hidden">{ui.stats.count}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ranked.map(({ category, ...c }) => (
                    <TableRow key={c.categoryId} tabIndex={0} className="cursor-pointer"
                      aria-label={ui.stats.openCategory(c.name, periodLabel(period))}
                      onClick={() => open(c.categoryId)} onKeyDown={(e) => e.key === 'Enter' && open(c.categoryId)}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-2.5">
                          {category && <CategoryIcon icon={category.icon} color={category.color} />}
                          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="truncate font-medium">{c.name}</span>
                            <div className="h-1.5 w-full max-w-48 rounded-full bg-muted" aria-hidden>
                              <div className="h-full rounded-full" style={{ width: `${c.share.toFixed(2)}%`, backgroundColor: c.fill }} />
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">{c.share.toFixed(1)}%</TableCell>
                      <TableCell className="text-right font-medium">{formatMoney(c.total)}</TableCell>
                      <TableCell className="pr-4 text-right text-muted-foreground max-md:hidden">{c.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </table>
              {!isPending && categories.length === 0 && (
                <p className="px-4 py-10 text-center text-sm text-muted-foreground">{ui.stats.nothingToList}</p>
              )}
            </div>
          </Card>
        </div>

        <CategoryTrend period={period} kind={kind} categories={categoryById} onPick={(year, month) => goTo(periodOf(year, month, startDay))} />
      </PageBody>
    </>
  )
}
