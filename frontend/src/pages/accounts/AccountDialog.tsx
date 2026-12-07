import { useState, type FormEvent } from 'react'
import Decimal from 'decimal.js'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ACCOUNT_TYPE_LABELS, useSaveAccount, type Account, type AccountType } from '@/lib/api/accounts'
import { isMoneyInput } from '@/lib/money'

/** Cards are entered as "amount owed" (positive) and stored negative (§5.2, §9.4 S5). */
function toForm(account?: Account) {
  const isCard = account?.type === 'CreditCard'
  const opening = new Decimal(account?.openingBalance ?? 0)
  return {
    name: account?.name ?? '',
    type: account?.type ?? ('Bank' as AccountType),
    opening: opening.isZero() ? '' : (isCard ? opening.neg() : opening).toString(),
    limit: account?.creditLimit ?? '',
    includeInNetWorth: account?.includeInNetWorth ?? true,
  }
}

const isAmount = (value: string) => value === '' || isMoneyInput(value, { allowNegative: true })

export function AccountDialog({ account, open, onOpenChange }: { account?: Account; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [form, setForm] = useState(() => toForm(account))
  const save = useSaveAccount()
  const isCard = form.type === 'CreditCard'
  const limitOk = isAmount(form.limit) && !form.limit.startsWith('-')
  const valid = form.name.trim() !== '' && isAmount(form.opening) && limitOk

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const opening = new Decimal(form.opening || 0)
    save.mutate(
      {
        id: account?.id,
        name: form.name,
        type: form.type,
        openingBalance: (isCard ? opening.neg() : opening).toString(),
        creditLimit: isCard && form.limit ? form.limit : null,
        includeInNetWorth: form.includeInNetWorth,
      },
      { onSuccess: () => onOpenChange(false) },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{account ? 'Edit account' : 'Add account'}</DialogTitle>
            <DialogDescription>Balances are calculated from the opening balance and your transactions.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="account-name">Name</Label>
            <Input id="account-name" value={form.name} maxLength={100} autoFocus
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="account-type">Type</Label>
            <Select value={form.type} onValueChange={(type) => setForm({ ...form, type: type as AccountType })}>
              <SelectTrigger id="account-type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="account-opening">{isCard ? 'Amount owed at start' : 'Opening balance'}</Label>
            <Input id="account-opening" inputMode="decimal" placeholder="0.00" className="tabular-nums"
              value={form.opening} aria-invalid={!isAmount(form.opening)}
              onChange={(e) => setForm({ ...form, opening: e.target.value.trim() })} />
            {isCard && <p className="text-xs text-muted-foreground">Enter what you owe as a positive number. Use a negative number for a credit balance.</p>}
          </div>

          {isCard && (
            <div className="grid gap-2">
              <Label htmlFor="account-limit">Credit limit (optional)</Label>
              <Input id="account-limit" inputMode="decimal" placeholder="0.00" className="tabular-nums"
                value={form.limit} aria-invalid={!limitOk}
                onChange={(e) => setForm({ ...form, limit: e.target.value.trim() })} />
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="account-networth" className="flex-col items-start gap-1">
              Include in net worth
              <span className="text-xs font-normal text-muted-foreground">Turn off for accounts you only track.</span>
            </Label>
            <Switch id="account-networth" checked={form.includeInNetWorth}
              onCheckedChange={(includeInNetWorth) => setForm({ ...form, includeInNetWorth })} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!valid || save.isPending}>{account ? 'Save' : 'Add account'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
