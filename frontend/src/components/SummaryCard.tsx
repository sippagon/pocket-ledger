import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** Label, big tabular amount, hint line (Transactions and Accounts summary rows). */
export function SummaryCard({ label, value, hint, className }: { label: string; value: string; hint: string; className?: string }) {
  return (
    <Card className="gap-1.5 px-5 py-[18px]">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className={cn('text-2xl font-semibold tracking-tight tabular-nums', className)}>{value}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </Card>
  )
}
