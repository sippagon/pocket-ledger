import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** ‹ December 2026 › (§9.4). */
export function MonthStepper({ label, onPrevious, onNext }: { label: string; onPrevious: () => void; onNext: () => void }) {
  return (
    <div className="flex h-9 items-center rounded-lg border">
      <Button variant="ghost" size="icon" className="size-[34px] rounded-r-none" aria-label="Previous month" onClick={onPrevious}>
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-36 border-x px-2.5 text-center text-sm leading-[34px] font-medium tabular-nums" aria-live="polite">
        {label}
      </span>
      <Button variant="ghost" size="icon" className="size-[34px] rounded-l-none" aria-label="Next month" onClick={onNext}>
        <ChevronRightIcon />
      </Button>
    </div>
  )
}
