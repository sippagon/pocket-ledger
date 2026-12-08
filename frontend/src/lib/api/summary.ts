import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'
import type { Money } from '@/lib/money'

export type MonthSummary = { month: number; from: string; to: string; income: Money; expense: Money; count: number }

/** The year's 12 periods (MonthStartDay rule), aggregated by the API. */
export function useMonthlySummary(year: number, enabled: boolean) {
  return useQuery({
    queryKey: ['summary', 'monthly', year],
    enabled,
    queryFn: () => apiFetch<MonthSummary[]>(`/api/summary/monthly?year=${year}`),
  })
}

/** One period of a category trend: each category's total (absent = none). */
export type TrendPeriod = { year: number; month: number; totals: Record<string, Money> }

/** Per-category totals for `months` periods ending with year/month, oldest first. */
export function useCategoryTrend(year: number, month: number, months: number, kind: 'Expense' | 'Income') {
  return useQuery({
    queryKey: ['summary', 'categories', year, month, months, kind],
    queryFn: () => apiFetch<TrendPeriod[]>(`/api/summary/categories?year=${year}&month=${month}&months=${months}&kind=${kind}`),
  })
}
