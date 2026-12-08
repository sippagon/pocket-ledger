import { useState, type FormEvent } from 'react'
import { CategoryIcon } from '@/components/CategoryIcon'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useSaveCategory, type Category, type CategoryKind } from '@/lib/api/categories'
import { CATEGORY_ICONS, PALETTE, themedColor } from '@/lib/categories'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { ui } from '@/lib/i18n'

export function CategoryDialog({ category, defaultKind, open, onOpenChange }: {
  category?: Category
  defaultKind: CategoryKind
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const dark = useTheme().resolvedTheme === 'dark'
  const save = useSaveCategory()
  const [form, setForm] = useState({
    name: category?.name ?? '',
    kind: category?.kind ?? defaultKind,
    icon: category?.icon ?? 'circle-ellipsis',
    color: category?.color ?? PALETTE[0].light,
  })
  // canDelete is false for system categories and any use (Trash included), the same cases the server
  // refuses a kind change for; the UI just doesn't offer it.
  const kindLocked = !!category && !category.canDelete

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate({ id: category?.id, ...form }, { onSuccess: () => onOpenChange(false) })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{category ? ui.categories.editTitle : ui.categories.add}</DialogTitle>
            <DialogDescription>{ui.categories.dialogHint}</DialogDescription>
          </DialogHeader>

          <div className="flex items-end gap-3">
            <CategoryIcon icon={form.icon} color={form.color} className="size-9" />
            <div className="grid flex-1 gap-2">
              <Label htmlFor="category-name">{ui.categories.name}</Label>
              <Input id="category-name" value={form.name} maxLength={60} autoFocus
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label>{ui.categories.kind}</Label>
            <Tabs value={form.kind} onValueChange={(kind) => !kindLocked && setForm({ ...form, kind: kind as CategoryKind })}>
              <TabsList>
                <TabsTrigger value="Expense" disabled={kindLocked}>{ui.common.types.Expense}</TabsTrigger>
                <TabsTrigger value="Income" disabled={kindLocked}>{ui.common.types.Income}</TabsTrigger>
              </TabsList>
            </Tabs>
            {kindLocked && <p className="text-xs text-muted-foreground">{ui.categories.kindLocked}</p>}
          </div>

          <div className="grid gap-2">
            <Label id="icon-label">{ui.categories.icon}</Label>
            <div role="radiogroup" aria-labelledby="icon-label" className="grid max-h-44 grid-cols-10 gap-1 overflow-y-auto rounded-lg border p-2">
              {Object.entries(CATEGORY_ICONS).map(([name, Icon]) => (
                <button key={name} type="button" role="radio" aria-checked={form.icon === name} aria-label={name}
                  onClick={() => setForm({ ...form, icon: name })}
                  className={cn('flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground',
                    form.icon === name && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground')}>
                  <Icon className="size-4" aria-hidden />
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            <Label id="color-label">{ui.categories.color}</Label>
            <div role="radiogroup" aria-labelledby="color-label" className="flex flex-wrap gap-2">
              {PALETTE.map((p) => (
                <button key={p.name} type="button" role="radio" aria-checked={form.color === p.light} aria-label={p.name}
                  onClick={() => setForm({ ...form, color: p.light })}
                  className={cn('size-7 rounded-full ring-offset-2 ring-offset-background',
                    form.color === p.light && 'ring-2 ring-foreground')}
                  style={{ backgroundColor: themedColor(p.light, dark) }} />
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{ui.common.cancel}</Button>
            <Button type="submit" disabled={!form.name.trim() || save.isPending}>{category ? ui.common.save : ui.categories.create}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
