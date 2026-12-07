import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'

export type Me = { objectId: string; name: string | null; email: string | null }

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ['me'],
    enabled,
    queryFn: () => apiFetch<Me>('/api/me'),
    staleTime: Infinity,
  })
}
