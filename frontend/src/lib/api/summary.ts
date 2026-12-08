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
