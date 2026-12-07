import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { plural } from '@/lib/utils'
import { useMergeCategory, type Category } from '@/lib/api/categories'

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
        toast.success(`Merged into ${target?.name}: ${result.movedCount} transactions moved`)
        onClose()
      },
    })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Merge “{source.name}”</DialogTitle>
          <DialogDescription>
            Its transactions move to the category you pick, then “{source.name}” is archived.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="merge-target">Merge into</Label>
          <Select value={targetId} onValueChange={setTargetId}>
            <SelectTrigger id="merge-target" className="w-full"><SelectValue placeholder="Choose a category" /></SelectTrigger>
            <SelectContent>
              {targets.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            {plural(count, 'transaction')} will move{target ? ` to “${target.name}”` : ''}.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={!target || merge.isPending}>Merge</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
