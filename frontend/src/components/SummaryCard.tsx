import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** Label, big tabular amount, hint line (Transactions and Accounts summary rows). */
export function SummaryCard({ label, value, hint, className }: { label: string; value: string; hint: string; className?: string }) {
  return (
    <Card className="gap-0.5 px-3 py-2.5 md:gap-1.5 md:px-5 md:py-[18px]">
      <span className="text-xs text-muted-foreground md:text-[13px]">{label}</span>
      <span className={cn('truncate text-sm font-semibold tracking-tight tabular-nums md:text-2xl', className)}>{value}</span>
      <span className="text-xs text-muted-foreground max-md:hidden">{hint}</span>
    </Card>
  )
}
