import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ui } from '@/lib/i18n'

type Props = { label: string; onPrevious: () => void; onNext: () => void; unit?: 'month' | 'year' }

/** ‹ December 2026 › (§9.4); the Monthly tab reuses it for years. */
export function MonthStepper({ label, onPrevious, onNext, unit = 'month' }: Props) {
  return (
    <div className="flex h-9 items-center rounded-lg border">
      <Button variant="ghost" size="icon" className="size-[34px] rounded-r-none" aria-label={ui.common.previous[unit]} onClick={onPrevious}>
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-36 border-x px-2.5 text-center text-sm leading-[34px] font-medium tabular-nums" aria-live="polite">
        {label}
      </span>
      <Button variant="ghost" size="icon" className="size-[34px] rounded-l-none" aria-label={ui.common.next[unit]} onClick={onNext}>
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
