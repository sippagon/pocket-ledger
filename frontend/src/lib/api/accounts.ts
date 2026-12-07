import { useMutation, useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api/client'
import type { Money } from '@/lib/money'

export type AccountType = 'Bank' | 'CreditCard' | 'EWallet'

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = { Bank: 'Bank', CreditCard: 'Credit Card', EWallet: 'E-Wallet' }

export type Account = {
  id: string
  name: string
  type: AccountType
  currency: string
  openingBalance: Money
  creditLimit: Money | null
  includeInNetWorth: boolean
  isArchived: boolean
  sortOrder: number
  balance: Money
  owed: Money | null
  availableCredit: Money | null
}

export type SaveAccount = {
  name: string
  type: AccountType
  openingBalance: Money
  creditLimit: Money | null
  includeInNetWorth: boolean
}

const key = ['accounts'] as const

/** All accounts, archived included; screens filter locally. Saves refetch it via the MutationCache (App.tsx). */
export function useAccounts() {
  return useQuery({ queryKey: key, queryFn: () => apiFetch<Account[]>('/api/accounts?includeArchived=true') })
}

export function useSaveAccount() {
  return useMutation({
    mutationFn: ({ id, ...body }: SaveAccount & { id?: string }) =>
      apiFetch<Account>(id ? `/api/accounts/${id}` : '/api/accounts', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }),
  })
}

/** 409 when the balance isn't zero (B9): the caller confirms, then retries with force. */
export function useArchiveAccount() {
  return useMutation({
    meta: { handlesErrors: true },
    mutationFn: ({ id, archive, force = false }: { id: string; archive: boolean; force?: boolean }) =>
      apiFetch<void>(`/api/accounts/${id}/${archive ? 'archive' : 'unarchive'}${force ? '?force=true' : ''}`, { method: 'POST' }),
  })
}

export function useDeleteAccount() {
  return useMutation({ mutationFn: (id: string) => apiFetch<void>(`/api/accounts/${id}`, { method: 'DELETE' }) })
}
