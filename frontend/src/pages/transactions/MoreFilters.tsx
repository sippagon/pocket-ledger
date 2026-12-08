import { useState } from 'react'
import { SlidersHorizontalIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ui } from '@/lib/i18n'
import { isMoneyInput } from '@/lib/money'
import { NO_FILTERS, rangeOf, type MoreFilterValues } from './filters'

/** Edits a draft and applies it when the popover closes, so typing a date doesn't load every date on the way. */
export function MoreFilters({ value, onChange }: { value: MoreFilterValues; onChange: (v: MoreFilterValues) => void }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const set = (patch: Partial<MoreFilterValues>) => setDraft((d) => ({ ...d, ...patch }))
  const active = (rangeOf(value) ? 1 : 0) + (isMoneyInput(value.min) ? 1 : 0) + (isMoneyInput(value.max) ? 1 : 0)
  const badRange = !!draft.from && !!draft.to && !rangeOf(draft)
  const toggle = (next: boolean) => {
    if (next) setDraft(value)
    else onChange(draft)
    setOpen(next)
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={ui.transactions.moreFilters}>
          <SlidersHorizontalIcon /> {ui.transactions.filters}
          {active > 0 && <Badge className="ml-0.5 h-5 min-w-5 rounded-full px-1.5 tabular-nums">{active}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-80 gap-4">
        <div className="grid gap-2">
          <span className="text-sm font-medium">{ui.transactions.dateRange}</span>
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" aria-label={ui.transactions.rangeFrom} value={draft.from} aria-invalid={badRange}
              onChange={(e) => set({ from: e.target.value })} className="tabular-nums" />
            <Input type="date" aria-label={ui.transactions.rangeTo} value={draft.to} aria-invalid={badRange}
              onChange={(e) => set({ to: e.target.value })} className="tabular-nums" />
          </div>
          <p className="text-xs text-muted-foreground">{ui.transactions.dateRangeHint}</p>
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">{ui.transactions.amountRange}</span>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1">
              <Label htmlFor="filter-min" className="text-xs font-normal text-muted-foreground">{ui.transactions.atLeast}</Label>
              <Input id="filter-min" inputMode="decimal" placeholder="0.00" value={draft.min} className="tabular-nums"
                aria-invalid={draft.min !== '' && !isMoneyInput(draft.min)} onChange={(e) => set({ min: e.target.value.trim() })} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="filter-max" className="text-xs font-normal text-muted-foreground">{ui.transactions.atMost}</Label>
              <Input id="filter-max" inputMode="decimal" placeholder="0.00" value={draft.max} className="tabular-nums"
                aria-invalid={draft.max !== '' && !isMoneyInput(draft.max)} onChange={(e) => set({ max: e.target.value.trim() })} />
            </div>
          </div>
        </div>
        <Button variant="ghost" size="sm" className="justify-self-start text-muted-foreground" disabled={Object.values(draft).every((v) => !v)}
          onClick={() => {
            setDraft(NO_FILTERS)
            onChange(NO_FILTERS)
            setOpen(false)
          }}>{ui.transactions.clearFilters}</Button>
      </PopoverContent>
    </Popover>
  )
}
