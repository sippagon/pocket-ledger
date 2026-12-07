import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'

export type DayOfWeek = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday'

export type Settings = {
  baseCurrency: string
  weekStart: DayOfWeek
  monthStartDay: number
  theme: 'System' | 'Light' | 'Dark'
  locale: string
}

export type Me = { objectId: string; name: string | null; email: string | null; settings: Settings }

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/api/me'),
    staleTime: Infinity,
  })
}
