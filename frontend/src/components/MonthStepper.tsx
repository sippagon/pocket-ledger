import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ui } from '@/lib/i18n'

type Props = { label: string; onPrevious: () => void; onNext: () => void; unit?: 'month' | 'year' }

/** ‹ December 2026 › (§9.4); the Monthly tab reuses it for years. */
export function MonthStepper({ label, onPrevious, onNext, unit = 'month' }: Props) {
  return (
    <div className="flex h-11 items-center rounded-lg border md:h-9">
      <Button variant="ghost" size="icon" className="aspect-square h-full w-auto rounded-r-none" aria-label={ui.common.previous[unit]} onClick={onPrevious}>
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-36 border-x px-2.5 text-center text-sm flex items-center justify-center self-stretch font-medium tabular-nums" aria-live="polite">
        {label}
      </span>
      <Button variant="ghost" size="icon" className="aspect-square h-full w-auto rounded-l-none" aria-label={ui.common.next[unit]} onClick={onNext}>
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
