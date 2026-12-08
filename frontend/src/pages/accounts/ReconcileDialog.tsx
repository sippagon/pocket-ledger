import { useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Account } from '@/lib/api/accounts'
import { useReconcile } from '@/lib/api/planning'
import { ui } from '@/lib/i18n'
import { formatMoney, isMoneyInput } from '@/lib/money'

/**
 * §3.2 reconcile: enter what the bank (or card statement) says; the difference is posted as a Balance Adjustment.
 * Cards are entered as the amount owed, like in the account form (a negative number is a credit balance).
 */
export function ReconcileDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const isCard = account.type === 'CreditCard'
  const [value, setValue] = useState('')
  const reconcile = useReconcile()
  // Cards show and take the amount owed: the balance with its sign flipped.
  const flip = (d: Decimal.Value) => (isCard ? new Decimal(d).neg() : new Decimal(d))
  const ok = isMoneyInput(value, { allowNegative: true })
  const target = ok ? flip(value) : null
  const difference = target?.minus(account.balance)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!target || difference?.isZero()) return
    reconcile.mutate({ accountId: account.id, balance: target.toString() }, {
      onSuccess: () => {
        toast.success(ui.reconcile.done(account.name, formatMoney(difference!, { signed: true })))
        onClose()
      },
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{ui.reconcile.title(account.name)}</DialogTitle>
            <DialogDescription>{ui.reconcile.hint}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="reconcile-balance">{isCard ? ui.reconcile.owedNow : ui.reconcile.balanceNow}</Label>
            <Input id="reconcile-balance" inputMode="decimal" placeholder="0.00" autoFocus className="tabular-nums"
              value={value} aria-invalid={value !== '' && !ok} onChange={(e) => setValue(e.target.value.trim())} />
            <p className="text-xs text-muted-foreground tabular-nums">
              {ui.reconcile.inLedger(formatMoney(flip(account.balance)))}
              {difference && !difference.isZero() && ` · ${ui.reconcile.adjustment(formatMoney(difference, { signed: true }))}`}
              {difference?.isZero() && ` · ${ui.reconcile.matches}`}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{ui.common.cancel}</Button>
            <Button type="submit" disabled={!target || difference?.isZero() || reconcile.isPending}>{ui.reconcile.submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
