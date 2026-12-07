import { MutationObserver, QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { SaveResult, SaveTransaction } from '@/lib/api/transactions'

// The real client pulls in MSAL, which needs browser config; the save only needs apiFetch.
const pending: ((r: SaveResult) => void)[] = []
vi.mock('@/lib/api/client', () => ({
  ApiError: class extends Error {},
  apiFetch: () => new Promise<SaveResult>((resolve) => pending.push(resolve)),
}))
const { saveTransactionOptions } = await import('@/lib/api/transactions')

const body: SaveTransaction = {
  type: 'Expense', date: '2026-12-07', time: '12:00:00', amount: '10', accountId: 'a', toAccountId: null,
  categoryId: 'c', note: null, fee: null,
}
const result = (id: string): SaveResult => ({ transaction: { ...body, id, linkedTxnId: null, version: 'v' }, warnings: [] })

describe('saveTransactionOptions', () => {
  it('reports every save, not only the latest, when saves overlap ("Save & add another")', async () => {
    const onSaved = vi.fn()
    const client = new QueryClient()
    const observer = new MutationObserver(client, saveTransactionOptions(client, onSaved))
    observer.subscribe(() => {}) // as useMutation does; per-call mutate() callbacks would now fire for "second" only

    const first = observer.mutate({ id: 'first', ...body })
    const second = observer.mutate({ id: 'second', ...body })
    await vi.waitFor(() => expect(pending).toHaveLength(2))
    pending[0](result('first'))
    pending[1](result('second'))
    await Promise.all([first, second])

    expect(onSaved.mock.calls.map(([r, isNew]) => [r.transaction.id, isNew])).toEqual([['first', true], ['second', true]])
  })
})
