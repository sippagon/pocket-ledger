import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'

export type DayOfWeek = 'Sunday' | 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday'

export type Settings = {
  baseCurrency: string
  weekStart: DayOfWeek
  monthStartDay: number
  theme: 'System' | 'Light' | 'Dark'
  locale: string
}

/** trashDays: how long Trash keeps a row. */
export type Me = { objectId: string; name: string | null; email: string | null; settings: Settings; trashDays: number }

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/api/me'),
    // Saves write it directly (below). A copy restored from the saved cache is refetched once (App.tsx).
    staleTime: Infinity,
  })
}

/** S8: week start and month start day (theme is per browser, see lib/theme). Updates the cached /me in place. */
export function useUpdateSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Pick<Settings, 'weekStart' | 'monthStartDay'>) =>
      apiFetch<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: (settings) => client.setQueryData<Me>(['me'], (me) => (me ? { ...me, settings } : me)),
  })
}

/** Deletes all of the user's data and starts over with the defaults; every cached list is refetched. */
export function useResetData() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch<Settings>('/api/settings/reset', { method: 'POST' }),
    onSuccess: (settings) => {
      client.setQueryData<Me>(['me'], (me) => (me ? { ...me, settings } : me))
      void client.invalidateQueries()
    },
  })
}
