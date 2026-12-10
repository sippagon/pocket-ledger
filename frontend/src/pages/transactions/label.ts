import type { Transaction } from '@/lib/api/transactions'
import type { Lookups } from './DailyList'

/** How a transaction is named in a list: a transfer is "From → To", anything else its category. */
export function transactionLabel(txn: Transaction, { accounts, categories }: Lookups) {
  const account = accounts.get(txn.accountId)?.name ?? '—'
  const category = txn.categoryId ? categories.get(txn.categoryId) : undefined
  const isTransfer = txn.type === 'Transfer'
  const title = isTransfer ? `${account} → ${accounts.get(txn.toAccountId ?? '')?.name ?? '—'}` : category?.name ?? '—'
  return { account, category: isTransfer ? undefined : category, isTransfer, title }
}
