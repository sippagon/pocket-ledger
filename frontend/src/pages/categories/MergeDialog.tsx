import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useMergeCategory, type Category } from '@/lib/api/categories'
import { ui } from '@/lib/i18n'

/** §5.3 merge: pick a target of the same kind; all transactions move there and the source is archived. */
export function MergeDialog({ source, categories, onClose }: { source: Category; categories: Category[]; onClose: () => void }) {
  const [targetId, setTargetId] = useState('')
  const merge = useMergeCategory()
  const targets = categories.filter((c) => c.kind === source.kind && c.id !== source.id && !c.isArchived)
  const target = targets.find((c) => c.id === targetId)
  const count = source.transactionCount

  const submit = () =>
    merge.mutate({ id: source.id, targetId }, {
      onSuccess: (result) => {
        toast.success(ui.categories.merged(target?.name ?? '', result.movedCount))
        onClose()
      },
    })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{ui.categories.mergeTitle(source.name)}</DialogTitle>
          <DialogDescription>{ui.categories.mergeHint(source.name)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="merge-target">{ui.categories.mergeInto}</Label>
          <Select value={targetId} onValueChange={setTargetId}>
            <SelectTrigger id="merge-target" className="w-full"><SelectValue placeholder={ui.categories.chooseCategory} /></SelectTrigger>
            <SelectContent>
              {targets.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            {ui.categories.willMove(count, target?.name)}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{ui.common.cancel}</Button>
          <Button onClick={submit} disabled={!target || merge.isPending}>{ui.categories.merge}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
