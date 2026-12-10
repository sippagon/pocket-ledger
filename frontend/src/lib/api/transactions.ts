import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError, apiFetch } from '@/lib/api/client'
import type { Money } from '@/lib/money'

export type TransactionType = 'Expense' | 'Income' | 'Transfer'

export type Transaction = {
  id: string
  type: TransactionType
  date: string
  /** "12:34:00" */
  time: string
  amount: Money
  accountId: string
  toAccountId: string | null
  categoryId: string | null
  note: string | null
  /** On a transfer's fee expense: the transfer. */
  linkedTxnId: string | null
  /** On a transfer: its fee. */
  fee: Money | null
  /** RowVersion, sent back as If-Match. */
  version: string
  /** Set only on Trash rows. */
  deletedAtUtc?: string | null
  /** Optimistic row not yet confirmed by the API (§7.4). */
  pending?: boolean
}

export type SaveTransaction = Pick<Transaction, 'type' | 'date' | 'time' | 'amount' | 'accountId' | 'toAccountId' | 'categoryId' | 'note' | 'fee'>

export type SaveResult = { transaction: Transaction; warnings: string[] }

const key = ['transactions'] as const

/** The API's largest page; a list of exactly this many may be cut short. */
export const PAGE_LIMIT = 1000

/** One period's transactions, newest first. Saves refetch it via the MutationCache (App.tsx). */
export function useTransactions(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: [...key, from, to],
    enabled,
    queryFn: () => apiFetch<Transaction[]>(`/api/transactions?from=${from}&to=${to}&pageSize=${PAGE_LIMIT}`),
  })
}

type SaveVars = SaveTransaction & { id: string; version?: string }

/**
 * New (no version): POST with a client id, shown at once in any loaded list it belongs to, and retried on network
 * failure (the id makes the retry safe). Existing: PUT with If-Match.
 *
 * `onSaved` runs for every save. Callbacks passed to `mutate()` run only for the latest call, so with
 * "Save & add another" an earlier save would lose its toast, Undo and B5/B6 warnings.
 */
export function useSaveTransaction(onSaved?: (result: SaveResult, isNew: boolean) => void) {
  return useMutation(saveTransactionOptions(useQueryClient(), onSaved))
}

/** The save mutation's options; exported for tests. */
export function saveTransactionOptions(client: QueryClient, onSaved?: (result: SaveResult, isNew: boolean) => void) {
  return {
    mutationFn: ({ id, version, ...body }: SaveVars) =>
      version
        ? apiFetch<SaveResult>(`/api/transactions/${id}`, { method: 'PUT', headers: { 'If-Match': `"${version}"` }, body: JSON.stringify(body) })
        : apiFetch<SaveResult>('/api/transactions', { method: 'POST', body: JSON.stringify({ id, ...body }) }),
    retry: (count: number, error: Error) => !(error instanceof ApiError) && count < 3,
    onMutate: async (vars: SaveVars) => {
      if (vars.version) return
      await client.cancelQueries({ queryKey: key })
      for (const [queryKey, list] of client.getQueriesData<Transaction[]>({ queryKey: key })) {
        const [, from, to] = queryKey as [string, string, string]
        if (list && vars.date >= from && vars.date <= to) {
          client.setQueryData<Transaction[]>(queryKey, [{ ...vars, linkedTxnId: null, version: '', pending: true }, ...list])
        }
      }
    },
    onSuccess: (result: SaveResult, vars: SaveVars) => onSaved?.(result, !vars.version),
  }
}

/** Moves it to Trash; a transfer takes its fee with it. */
export function useDeleteTransaction() {
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: string }) =>
      apiFetch<void>(`/api/transactions/${id}`, { method: 'DELETE', headers: { 'If-Match': `"${version}"` } }),
  })
}

/** Trash, last deleted first; a transfer's fee is the one deleted with it. Its own key: the period lists under
 * ['transactions'] get optimistic adds. */
export function useTrash() {
  return useQuery({ queryKey: ['trash'], queryFn: () => apiFetch<Transaction[]>('/api/transactions/trash') })
}

export function useRestoreTransaction() {
  return useMutation({ mutationFn: (id: string) => apiFetch<void>(`/api/transactions/${id}/restore`, { method: 'POST' }) })
}
