import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import type { AccountType } from '@/lib/api/accounts'
import type { CategoryKind } from '@/lib/api/categories'
import { apiFetch } from '@/lib/api/client'
import type { TransactionType } from '@/lib/api/transactions'
import type { Money } from '@/lib/money'

export type ImportMode = 'Merge' | 'ReplaceRange' | 'ReplaceAll'

export const IMPORT_MODE_LABELS: Record<ImportMode, string> = { Merge: 'Merge', ReplaceRange: 'Replace date range', ReplaceAll: 'Replace all' }
export type MappingAction = 'Existing' | 'Create' | 'Exclude'

export type NameMatch = { name: string; kind: CategoryKind | null; rows: number; matchId: string | null; matchArchived: boolean }
export type ImportFlag = { line: number; reason: string }
export type ImportPreview = {
  previewId: string; fileName: string; rowCount: number; from: string | null; to: string | null
  accounts: NameMatch[]; categories: NameMatch[]; flagged: ImportFlag[]
}

export type AccountDecision = { name: string; action: MappingAction; accountId?: string; type?: AccountType }
export type CategoryDecision = { name: string; kind: CategoryKind; action: MappingAction; categoryId?: string }
export type ImportRequest = {
  previewId: string; mode: ImportMode; accounts: AccountDecision[]; categories: CategoryDecision[]
  decisions: Record<string, string>
}

export type DuplicateRow = { key: string; date: string; type: TransactionType; amount: Money; account: string; category: string | null; note: string | null; import: boolean }
export type ChangedRow = { key: string; date: string; type: TransactionType; account: string; newAmount: Money; existingAmount: Money; decision: 'Keep' | 'Replace' | 'Both' }
export type ImportPlan = {
  new: number; alreadyImported: number; excluded: number; flagged: number; toReplace: number; from: string | null; to: string | null
  createdAccounts: number; createdCategories: number; possibleDuplicates: DuplicateRow[]; changed: ChangedRow[]; batchId: string | null
}

export type ImportBatch = {
  id: string; fileName: string; mode: ImportMode; createdAtUtc: string; createdCount: number; replacedCount: number
  undoneAtUtc: string | null; canUndo: boolean; editedCount: number
}

/** Step 1: upload and parse; the API keeps the parsed file for an hour. */
export function usePreviewImport() {
  return useMutation({
    mutationFn: ({ file, appendSubcategory, appendDescription }: { file: File; appendSubcategory: boolean; appendDescription: boolean }) => {
      const form = new FormData()
      form.append('file', file)
      form.append('appendSubcategory', String(appendSubcategory))
      form.append('appendDescription', String(appendDescription))
      return apiFetch<ImportPreview>('/api/import/money-manager/preview', { method: 'POST', body: form })
    },
  })
}

/** Step 3: what the import would do (a read; nothing is written). Keeps the last counts while a change reloads them. */
export function useImportPlan(request: ImportRequest) {
  return useQuery({
    queryKey: ['import-plan', request],
    queryFn: () => apiFetch<ImportPlan>('/api/import/money-manager/plan', { method: 'POST', body: JSON.stringify(request) }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })
}

/** The import itself: the same plan, saved in one database transaction. */
export function useImportCommit() {
  return useMutation({
    mutationFn: (request: ImportRequest) =>
      apiFetch<ImportPlan>('/api/import/money-manager/commit', { method: 'POST', body: JSON.stringify(request) }),
  })
}

export function useImportBatches() {
  return useQuery({ queryKey: ['import-batches'], queryFn: () => apiFetch<ImportBatch[]>('/api/import/batches') })
}

export function useUndoImport() {
  return useMutation({ mutationFn: (id: string) => apiFetch<void>(`/api/import/batches/${id}/undo`, { method: 'POST' }) })
}
