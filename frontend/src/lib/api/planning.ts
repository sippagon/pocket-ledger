import { useMutation, useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'
import type { SaveResult, TransactionType } from '@/lib/api/transactions'
import type { Money } from '@/lib/money'

/** The transaction fields templates and recurring rules share: a transaction without its date and time. */
export type Draft = {
  type: TransactionType
  amount: Money
  accountId: string
  toAccountId: string | null
  categoryId: string | null
  note: string | null
  fee: Money | null
}

export type Template = Draft & { id: string; name: string }

export type RepeatFrequency = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly'
export type Schedule = { frequency: RepeatFrequency; interval: number; startDate: string; time: string; endDate: string | null }
export type RecurringRule = Draft & Schedule & { id: string; nextDate: string | null }

export type Budget = { categoryId: string | null; amount: Money }

/** A template or rule as the add panel's starting values. */
export const draftOf = ({ type, amount, accountId, toAccountId, categoryId, note, fee }: Draft): Draft =>
  ({ type, amount, accountId, toAccountId, categoryId, note, fee })

export function useTemplates() {
  return useQuery({ queryKey: ['templates'], queryFn: () => apiFetch<Template[]>('/api/templates') })
}

export function useSaveTemplate() {
  return useMutation({
    mutationFn: (body: Draft & { name: string }) => apiFetch<Template>('/api/templates', { method: 'POST', body: JSON.stringify(body) }),
  })
}

export function useDeleteTemplate() {
  return useMutation({ mutationFn: (id: string) => apiFetch<void>(`/api/templates/${id}`, { method: 'DELETE' }) })
}

/** Saving a rule also creates its occurrences that are already due, so transaction lists refetch (App.tsx). */
export function useRecurring() {
  return useQuery({ queryKey: ['recurring'], queryFn: () => apiFetch<RecurringRule[]>('/api/recurring') })
}

export function useSaveRecurring() {
  return useMutation({
    mutationFn: ({ id, ...body }: Draft & Schedule & { id?: string }) =>
      apiFetch<RecurringRule>(id ? `/api/recurring/${id}` : '/api/recurring', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }),
  })
}

export function useDeleteRecurring() {
  return useMutation({ mutationFn: (id: string) => apiFetch<void>(`/api/recurring/${id}`, { method: 'DELETE' }) })
}

export function useBudgets() {
  return useQuery({ queryKey: ['budgets'], queryFn: () => apiFetch<Budget[]>('/api/budgets') })
}

/** Replaces every budget at once. */
export function useSaveBudgets() {
  return useMutation({
    mutationFn: (budgets: Budget[]) => apiFetch<Budget[]>('/api/budgets', { method: 'PUT', body: JSON.stringify(budgets) }),
  })
}

/** §3.2 reconcile: posts a Balance Adjustment so today's balance becomes `balance`. */
export function useReconcile() {
  return useMutation({
    mutationFn: ({ accountId, balance }: { accountId: string; balance: Money }) =>
      apiFetch<SaveResult>(`/api/accounts/${accountId}/reconcile`, { method: 'POST', body: JSON.stringify({ balance }) }),
  })
}
