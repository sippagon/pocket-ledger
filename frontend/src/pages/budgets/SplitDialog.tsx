import { useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { CategoryIcon } from '@/components/CategoryIcon'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { Category } from '@/lib/api/categories'
import { ui } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { allocated, isPercent, percentOf, shareAmount } from './split'

/**
 * Splits the total budget across categories by percentage. Starts from each category's current budget as a share of
 * the total; Apply fills the budget fields (0% leaves one empty), and Save on the page stores them.
 */
export function SplitDialog({ total, categories, amounts, onApply, onClose }: {
  total: string
  categories: Category[]
  amounts: Record<string, string>
  onApply: (amounts: Record<string, string>) => void
  onClose: () => void
}) {
  const [percents, setPercents] = useState<Record<string, string>>(() =>
    Object.fromEntries(categories.map((c) => [c.id, percentOf(amounts[c.id], total)])))
  const values = Object.values(percents)
  const sum = allocated(values)
  const valid = values.every((p) => p === '' || isPercent(p)) && sum.lte(100)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    onApply(Object.fromEntries(categories.map((c) => {
      const p = percents[c.id]
      return [c.id, p && isPercent(p) && Number(p) > 0 ? shareAmount(total, p) : '']
    })))
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{ui.budgets.splitTitle(formatMoney(total))}</DialogTitle>
            <DialogDescription>{ui.budgets.splitHint}</DialogDescription>
          </DialogHeader>

          <div className="max-h-[50vh] overflow-y-auto rounded-lg border">
            {categories.map((c) => {
              const p = percents[c.id] ?? ''
              return (
                <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_88px_110px] items-center gap-3 border-t px-3 py-2 first:border-t-0">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <CategoryIcon icon={c.icon} color={c.color} />
                    <span className="truncate text-sm font-medium">{c.name}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Input inputMode="decimal" placeholder="0" value={p} aria-label={ui.budgets.shareFor(c.name)}
                      aria-invalid={p !== '' && !isPercent(p)} className="h-8 text-right tabular-nums"
                      onChange={(e) => setPercents((all) => ({ ...all, [c.id]: e.target.value.trim() }))} />
                    <span className="text-sm text-muted-foreground">%</span>
                  </span>
                  <span className="text-right text-sm tabular-nums text-muted-foreground">
                    {p && isPercent(p) && Number(p) > 0 ? formatMoney(shareAmount(total, p)) : '—'}
                  </span>
                </div>
              )
            })}
          </div>

          <p className={cn('text-[13px] tabular-nums', sum.gt(100) ? 'text-negative' : 'text-muted-foreground')} aria-live="polite">
            {sum.gt(100)
              ? ui.budgets.overAllocated(sum.toString())
              : ui.budgets.allocated(sum.toString(), formatMoney(new Decimal(total).times(new Decimal(100).minus(sum)).div(100)))}
          </p>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{ui.common.cancel}</Button>
            <Button type="submit" disabled={!valid}>{ui.budgets.apply}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
