import { useState } from 'react'
import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVerticalIcon, MoreHorizontalIcon, PlusIcon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { CategoryIcon } from '@/components/CategoryIcon'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  useArchiveCategory, useCategories, useDeleteCategory, useReorderCategories, type Category, type CategoryKind,
} from '@/lib/api/categories'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { CategoryDialog } from './CategoryDialog'
import { MergeDialog } from './MergeDialog'
import { ui } from '@/lib/i18n'

/** Phone: grip · name · this month · menu; the count and status columns hide (archived rows are dimmed). */
const COLUMNS = 'grid grid-cols-[24px_minmax(0,1fr)_auto_32px] items-center gap-3 md:grid-cols-[24px_minmax(0,1fr)_120px_140px_100px_32px]'

type Actions = {
  onEdit: (c: Category) => void
  onMerge: (c: Category) => void
  onArchive: (c: Category) => void
  onDelete: (c: Category) => void
}

function CategoryRow({ category: c, draggable, actions }: { category: Category; draggable: boolean; actions: Actions }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: c.id, disabled: !draggable })

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(COLUMNS, 'border-t bg-card px-4 py-2', c.isArchived && 'opacity-60', isDragging && 'relative z-10 shadow-md')}>
      <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} disabled={!draggable}
        aria-label={ui.categories.reorder(c.name)}
        className="flex size-6 cursor-grab touch-none items-center justify-center rounded text-muted-foreground disabled:cursor-default disabled:opacity-30">
        <GripVerticalIcon className="size-4" aria-hidden />
      </button>
      <span className="flex min-w-0 items-center gap-2.5">
        <CategoryIcon icon={c.icon} color={c.color} />
        <span className="truncate text-sm font-medium">{c.name}</span>
        {c.isSystem && <Badge variant="outline" className="text-muted-foreground">{ui.categories.system}</Badge>}
      </span>
      <span className="text-right text-sm tabular-nums max-md:hidden">{c.transactionCount}</span>
      <span className="text-right text-sm tabular-nums">{formatMoney(c.periodTotal)}</span>
      <Badge variant={c.isArchived ? 'secondary' : 'outline'} className={cn('max-md:hidden', !c.isArchived && 'border-transparent')}>
        {c.isArchived ? ui.categories.archived : ui.categories.active}
      </Badge>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={ui.masterData.actionsFor(c.name)}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onSelect={() => actions.onEdit(c)}>{ui.categories.editMenu}</DropdownMenuItem>
          {!c.isSystem && (
            <>
              <DropdownMenuItem disabled={c.isArchived} onSelect={() => actions.onMerge(c)}>{ui.categories.mergeMenu}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => actions.onArchive(c)}>{c.isArchived ? ui.masterData.unarchive : ui.masterData.archive}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={!c.canDelete} onSelect={() => actions.onDelete(c)}
                className="flex-col items-start gap-0.5">
                {ui.common.delete}
                {!c.canDelete && (
                  <span className="text-xs text-muted-foreground">{ui.categories.inUse}</span>
                )}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function CategoriesPage() {
  const { data: categories, isPending } = useCategories()
  const reorder = useReorderCategories()
  const archive = useArchiveCategory()
  const remove = useDeleteCategory()
  const [kind, setKind] = useState<CategoryKind>('Expense')
  const [filter, setFilter] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const [merging, setMerging] = useState<Category | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }))

  const all = categories ?? []
  const ofKind = all.filter((c) => c.kind === kind).sort((a, b) => a.sortOrder - b.sortOrder)
  const rows = ofKind.filter((c) =>
    (showArchived || !c.isArchived) && c.name.toLowerCase().includes(filter.trim().toLowerCase()))
  // Reordering a filtered subset would be ambiguous, so drag is off while filtering.
  const draggable = filter.trim() === ''
  const activeCount = (k: CategoryKind) => all.filter((c) => c.kind === k && !c.isArchived).length

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const ids = ofKind.map((c) => c.id)
    const moved = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
    reorder.mutate(moved.map((id, sortOrder) => ({ id, sortOrder })))
  }

  const actions: Actions = {
    onEdit: setEditing,
    onMerge: setMerging,
    onArchive: (c) => archive.mutate({ id: c.id, archive: !c.isArchived },
      { onSuccess: () => toast.success(ui.masterData.archivedToast(c.name, !c.isArchived)) }),
    onDelete: setDeleting,
  }

  return (
    <>
      <PageHeader title={ui.categories.title}>
        <Badge variant="secondary" className="mr-auto text-muted-foreground max-md:hidden">{ui.nav.masterData}</Badge>
        <Button onClick={() => setEditing('new')}><PlusIcon /> {ui.categories.add}</Button>
      </PageHeader>

      <PageBody>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs value={kind} onValueChange={(k) => setKind(k as CategoryKind)}>
            <TabsList>
              <TabsTrigger value="Expense">{ui.common.types.Expense} · {activeCount('Expense')}</TabsTrigger>
              <TabsTrigger value="Income">{ui.common.types.Income} · {activeCount('Income')}</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap items-center gap-3 max-md:w-full">
            <div className="relative w-full md:w-56">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={ui.categories.filterPlaceholder}
                aria-label={ui.categories.filter} className="pl-9" />
            </div>
            <Switch id="show-archived-categories" checked={showArchived} onCheckedChange={setShowArchived} />
            <Label htmlFor="show-archived-categories">{ui.masterData.showArchived}</Label>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className={cn(COLUMNS, 'px-4 py-2.5 text-[13px] text-muted-foreground max-md:hidden')}>
            <span /><span>{ui.categories.columns.category}</span><span className="text-right">{ui.categories.columns.transactions}</span>
            <span className="text-right">{ui.categories.columns.thisMonth}</span><span>{ui.categories.columns.status}</span><span />
          </div>

          {isPending && <div className="flex flex-col gap-2 border-t p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-8" />)}</div>}

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={rows.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              {rows.map((c) => <CategoryRow key={c.id} category={c} draggable={draggable} actions={actions} />)}
            </SortableContext>
          </DndContext>

          {!isPending && rows.length === 0 && (
            <p className="border-t px-4 py-8 text-center text-sm text-muted-foreground">{ui.categories.noMatch}</p>
          )}

          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t px-4 py-2.5 text-[13px] text-muted-foreground">
            <span>
              {ui.categories.footer(rows.length, ofKind.length, ofKind.filter((c) => c.isSystem).length, ofKind.filter((c) => c.isArchived).length)}
            </span>
            <span>{ui.categories.dragHint}</span>
          </div>
        </div>
      </PageBody>

      {editing && (
        <CategoryDialog key={editing === 'new' ? 'new' : editing.id} open defaultKind={kind}
          category={editing === 'new' ? undefined : editing} onOpenChange={(open) => !open && setEditing(null)} />
      )}
      {merging && <MergeDialog source={merging} categories={all} onClose={() => setMerging(null)} />}

      <ConfirmDialog open={!!deleting} destructive title={ui.masterData.deleteTitle(deleting?.name ?? '')}
        description={ui.categories.deleteText} confirmLabel={ui.common.delete} onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => toast.success(ui.masterData.deleted(deleting.name)) })} />
    </>
  )
}
