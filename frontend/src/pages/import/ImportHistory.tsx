import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { IMPORT_MODE_LABELS, useImportBatches, useUndoImport, type ImportBatch } from '@/lib/api/imports'
import { plural } from '@/lib/utils'

/** §8.2 undo: each import can be undone for 30 days; it warns when imported rows were edited since. */
export function ImportHistory() {
  const { data: batches } = useImportBatches()
  const undo = useUndoImport()
  const [undoing, setUndoing] = useState<ImportBatch | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Import history</CardTitle>
        <CardDescription>Undo removes what an import added and brings back what it moved to Trash.</CardDescription>
      </CardHeader>
      <CardContent>
        {!batches?.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No imports yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {batches.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{b.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(b.createdAtUtc).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · {IMPORT_MODE_LABELS[b.mode]} ·{' '}
                    {b.createdCount} added{b.replacedCount > 0 && ` · ${b.replacedCount} to Trash`}
                  </span>
                </div>
                {b.undoneAtUtc ? <Badge variant="secondary">Undone</Badge>
                  : b.canUndo && <Button size="sm" variant="outline" onClick={() => setUndoing(b)}>Undo</Button>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <ConfirmDialog open={!!undoing} destructive title={`Undo the import of “${undoing?.fileName}”?`}
        description={[
          `Its ${plural(undoing?.createdCount ?? 0, 'transaction')} will be removed`,
          undoing?.replacedCount ? `, ${undoing.replacedCount} moved to Trash will come back` : '',
          ', and accounts or categories it created will be deleted if nothing else uses them.',
          undoing?.editedCount ? ` ${plural(undoing.editedCount, 'imported transaction')} were edited since the import and will be removed too.` : '',
        ].join('')}
        confirmLabel="Undo import" onClose={() => setUndoing(null)}
        onConfirm={() => undoing && undo.mutate(undoing.id, { onSuccess: () => toast.success('Import undone') })} />
    </Card>
  )
}
