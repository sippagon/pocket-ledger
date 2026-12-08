import { useState } from 'react'
import { CalendarIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { fromIsoDate, toIsoDate } from '@/lib/period'
import { ui } from '@/lib/i18n'

/** Labeled date picker (shadcn Popover + Calendar) over an ISO date string. */
export function DateField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false)
  const date = fromIsoDate(value)
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button id={id} type="button" variant="outline" className="justify-start font-normal tabular-nums">
            <CalendarIcon className="text-muted-foreground" />
            {date.toLocaleDateString(ui.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar mode="single" selected={date} defaultMonth={date} autoFocus
            onSelect={(picked) => {
              if (!picked) return
              onChange(toIsoDate(picked))
              setOpen(false)
            }} />
        </PopoverContent>
      </Popover>
    </div>
  )
}
