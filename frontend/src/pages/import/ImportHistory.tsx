import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useImportBatches, useUndoImport, type ImportBatch } from '@/lib/api/imports'
import { ui } from '@/lib/i18n'

/** §8.2 undo: each import can be undone for 30 days; it warns when imported rows were edited since. */
export function ImportHistory() {
  const { data: batches } = useImportBatches()
  const undo = useUndoImport()
  const [undoing, setUndoing] = useState<ImportBatch | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{ui.import.history}</CardTitle>
        <CardDescription>{ui.import.historyHint}</CardDescription>
      </CardHeader>
      <CardContent>
        {!batches?.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{ui.import.noImports}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {batches.map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{b.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    {ui.import.batchMeta(new Date(b.createdAtUtc).toLocaleString(ui.locale, { dateStyle: 'medium', timeStyle: 'short' }),
                      ui.import.modes[b.mode], b.createdCount, b.replacedCount)}
                  </span>
                </div>
                {b.undoneAtUtc ? <Badge variant="secondary">{ui.import.undone}</Badge>
                  : b.canUndo && <Button size="sm" variant="outline" onClick={() => setUndoing(b)}>{ui.common.undo}</Button>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <ConfirmDialog open={!!undoing} destructive title={ui.import.undoTitle(undoing?.fileName ?? '')}
        description={ui.import.undoText(undoing?.createdCount ?? 0, undoing?.replacedCount ?? 0, undoing?.editedCount ?? 0)}
        confirmLabel={ui.import.undoImport} onClose={() => setUndoing(null)}
        onConfirm={() => undoing && undo.mutate(undoing.id, { onSuccess: () => toast.success(ui.import.undoneToast) })} />
    </Card>
  )
}
