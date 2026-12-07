import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'
import type { Money } from '@/lib/money'

export type CategoryKind = 'Income' | 'Expense'

export type Category = {
  id: string
  name: string
  kind: CategoryKind
  icon: string
  color: string
  isSystem: boolean
  isArchived: boolean
  sortOrder: number
  transactionCount: number
  periodTotal: Money
  canDelete: boolean
}

export type SaveCategory = { name: string; kind: CategoryKind; icon: string; color: string }

const key = ['categories'] as const

/** Both kinds, archived included; screens filter locally. Saves refetch it via the MutationCache (App.tsx). */
export function useCategories() {
  return useQuery({ queryKey: key, queryFn: () => apiFetch<Category[]>('/api/categories?includeArchived=true') })
}

export function useSaveCategory() {
  return useMutation({
    mutationFn: ({ id, ...body }: SaveCategory & { id?: string }) =>
      apiFetch(id ? `/api/categories/${id}` : '/api/categories', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }),
  })
}

export function useArchiveCategory() {
  return useMutation({
    mutationFn: ({ id, archive }: { id: string; archive: boolean }) =>
      apiFetch(`/api/categories/${id}/${archive ? 'archive' : 'unarchive'}`, { method: 'POST' }),
  })
}

export function useMergeCategory() {
  return useMutation({
    mutationFn: ({ id, targetId }: { id: string; targetId: string }) =>
      apiFetch<{ movedCount: number }>(`/api/categories/${id}/merge`, { method: 'POST', body: JSON.stringify({ targetId }) }),
  })
}

export function useDeleteCategory() {
  return useMutation({ mutationFn: (id: string) => apiFetch(`/api/categories/${id}`, { method: 'DELETE' }) })
}

/** Optimistic: the list shows the new order at once. */
export function useReorderCategories() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (order: { id: string; sortOrder: number }[]) =>
      apiFetch('/api/categories/order', { method: 'PUT', body: JSON.stringify(order) }),
    onMutate: (order) => {
      const position = new Map(order.map((o) => [o.id, o.sortOrder]))
      client.setQueryData<Category[]>(key, (list) => list?.map((c) => ({ ...c, sortOrder: position.get(c.id) ?? c.sortOrder })))
    },
  })
}
