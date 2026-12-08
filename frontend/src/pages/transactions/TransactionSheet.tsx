import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { toast } from 'sonner'
import { CategoryIcon } from '@/components/CategoryIcon'
import { DateField } from '@/components/DateField'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Account } from '@/lib/api/accounts'
import type { Category } from '@/lib/api/categories'
import {
  useDeleteTransaction, useSaveTransaction, type SaveTransaction, type Transaction,
  type TransactionType,
} from '@/lib/api/transactions'
import { formatMoney, isMoneyInput } from '@/lib/money'
import { ledgerNow } from '@/lib/period'
import { cn } from '@/lib/utils'
import { ui } from '@/lib/i18n'

/** Edit an existing transaction, or start a new one (optionally from a template, e.g. Duplicate). */
export type SheetRequest = { transaction?: Transaction; template?: Partial<SaveTransaction> }

type Lookups = { accounts: Account[]; categories: Category[] }

type Form = {
  type: TransactionType
  amount: string
  accountId: string
  toAccountId: string
  categoryId: string
  date: string
  time: string
  note: string
  fee: string
}

const LAST_USED = 'pocket-ledger-last-used'
type LastUsed = { accountId?: string; Expense?: string; Income?: string }
const readLastUsed = (): LastUsed => JSON.parse(localStorage.getItem(LAST_USED) ?? '{}') as LastUsed
const kindOf = (type: TransactionType) => (type === 'Income' ? 'Income' : 'Expense')

/** B4: archived accounts and categories are offered only where the transaction already uses them. */
const usable = <T extends { id: string; isArchived: boolean }>(list: T[], ...current: (string | null | undefined)[]) =>
  list.filter((x) => !x.isArchived || current.includes(x.id))

/**
 * S3 (§9.4). The mutations live here, outside the keyed form, so their callbacks (toasts with Undo) still run after
 * the form has closed.
 */
export function TransactionSheet({ request, onClose, ...lookups }: { request: SheetRequest | null; onClose: () => void } & Lookups) {
  const remove = useDeleteTransaction()
  const save = useSaveTransaction((result, isNew) => {
    const undo = isNew
      ? { label: ui.common.undo, onClick: () => remove.mutate({ id: result.transaction.id, version: result.transaction.version }) }
      : undefined
    // B5/B6 never block the save; they ride along with the confirmation.
    if (result.warnings.length > 0) toast.warning(ui.transactionForm.savedWithWarnings(result.warnings), { action: undo })
    else toast.success(isNew ? ui.transactionForm.added : ui.transactionForm.saved, { action: undo })
  })

  /** Returns at once for new rows: they're optimistic (§7.4), so the sheet doesn't wait for the API. */
  const submit = (body: SaveTransaction, addAnother: boolean) => {
    const editing = request?.transaction
    if (editing) {
      save.mutate({ id: editing.id, version: editing.version, ...body }, { onSuccess: onClose })
      return
    }
    save.mutate({ id: crypto.randomUUID(), ...body })
    if (!addAnother) onClose()
  }

  return (
    <Sheet open={!!request} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-[440px] gap-0 data-[side=right]:sm:max-w-[440px]">
        {request && (
          <TransactionForm key={request.transaction?.id ?? 'new'} request={request}
            saving={save.isPending && !!request.transaction} onSubmit={submit} onCancel={onClose} {...lookups} />
        )}
      </SheetContent>
    </Sheet>
  )
}

type FormProps = Lookups & {
  request: SheetRequest
  saving: boolean
  onSubmit: (body: SaveTransaction, addAnother: boolean) => void
  onCancel: () => void
}

function TransactionForm({ request, saving, onSubmit, onCancel, accounts, categories }: FormProps) {
  const editing = request.transaction
  const [form, setForm] = useState(() => initialForm(editing ?? request.template, accounts, categories))
  const amountInput = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))

  const isTransfer = form.type === 'Transfer'
  const kind = kindOf(form.type)
  const accountChoices = usable(accounts, editing?.accountId, editing?.toAccountId)
  const categoryChoices = usable(categories.filter((c) => c.kind === kind), editing?.categoryId).toSorted((a, b) => a.sortOrder - b.sortOrder)
  const selected = categoryChoices.find((c) => c.id === form.categoryId)
  const grid = categoryChoices.slice(0, 8)
  if (selected && !grid.includes(selected)) grid.splice(7, 1, selected)

  const feeOk = form.fee === '' || isMoneyInput(form.fee)
  const valid = isMoneyInput(form.amount) && Number(form.amount) > 0 && !!form.accountId && !!form.date && !!form.time && feeOk
    && (isTransfer ? !!form.toAccountId && form.toAccountId !== form.accountId : !!selected)

  const changeType = (value: string) => {
    const type = value as TransactionType
    if (!type || type === form.type) return
    const nextKind = kindOf(type)
    set({ type, categoryId: nextKind === kind ? form.categoryId : readLastUsed()[nextKind] ?? '' })
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!valid) return
    const addAnother = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'another'
    localStorage.setItem(LAST_USED, JSON.stringify({ ...readLastUsed(), accountId: form.accountId, ...(isTransfer ? {} : { [kind]: form.categoryId }) }))
    onSubmit({
      type: form.type,
      date: form.date,
      time: `${form.time}:00`,
      amount: form.amount,
      accountId: form.accountId,
      toAccountId: isTransfer ? form.toAccountId : null,
      categoryId: isTransfer ? null : form.categoryId,
      note: form.note.trim() || null,
      fee: isTransfer && form.fee && Number(form.fee) > 0 ? form.fee : null,
    }, addAnother)
    if (addAnother) {
      // Keeps type, account(s), category and date; amount, note, fee and time start fresh.
      set({ amount: '', note: '', fee: '', time: ledgerNow().time })
      amountInput.current?.focus()
    }
  }

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.requestSubmit()
  }

  return (
    <form onSubmit={submit} onKeyDown={onKeyDown} className="flex h-full min-h-0 flex-col">
      <SheetHeader className="gap-1 px-6 pt-5 pb-4">
        <SheetTitle className="text-[17px]">{editing ? ui.transactionForm.editTitle : ui.transactionForm.newTitle}</SheetTitle>
        <SheetDescription>{editing ? ui.transactionForm.editHint : ui.transactionForm.newHint}</SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-auto px-6 pb-5">
        <ToggleGroup type="single" value={form.type} onValueChange={changeType} aria-label={ui.transactions.type} spacing={1}
          className="grid w-full grid-cols-3 rounded-lg bg-muted p-[3px]">
          {(['Expense', 'Income', 'Transfer'] as const).map((t) => (
            <ToggleGroupItem key={t} value={t} className="h-8 rounded-md data-[state=on]:bg-background data-[state=on]:font-semibold data-[state=on]:shadow-sm">
              {ui.common.types[t]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="grid gap-1.5">
          <Label htmlFor="txn-amount">{ui.transactionForm.amount}</Label>
          <div className="flex h-16 items-center gap-2 rounded-[10px] border-2 border-input px-4 focus-within:border-foreground">
            <span className="text-2xl text-muted-foreground" aria-hidden>฿</span>
            <input id="txn-amount" ref={amountInput} autoFocus inputMode="decimal" autoComplete="off" placeholder="0.00" value={form.amount}
              aria-invalid={form.amount !== '' && !isMoneyInput(form.amount)}
              onChange={(e) => set({ amount: e.target.value.trim() })}
              className={cn('w-full bg-transparent text-3xl font-semibold tabular-nums outline-none placeholder:text-muted-foreground/50',
                form.type === 'Income' ? 'text-income' : form.type === 'Expense' ? 'text-expense' : 'text-foreground')} />
          </div>
        </div>

        {isTransfer ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <AccountSelect id="txn-from" label={ui.transactionForm.from} value={form.accountId} accounts={accountChoices} onChange={(accountId) => set({ accountId })} />
              <AccountSelect id="txn-to" label={ui.transactionForm.to} value={form.toAccountId} accounts={accountChoices.filter((a) => a.id !== form.accountId)}
                onChange={(toAccountId) => set({ toAccountId })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="txn-fee">
                {ui.transactionForm.fee} <span className="font-normal text-muted-foreground">{ui.transactionForm.feeHint}</span>
              </Label>
              <Input id="txn-fee" inputMode="decimal" placeholder="0.00" className="tabular-nums" value={form.fee} aria-invalid={!feeOk}
                onChange={(e) => set({ fee: e.target.value.trim() })} />
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-2">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-medium" id="txn-category-label">{ui.transactionForm.category}</span>
                <AllCategories categories={categoryChoices} onPick={(categoryId) => set({ categoryId })} />
              </div>
              <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-labelledby="txn-category-label">
                {grid.map((c) => (
                  <button key={c.id} type="button" role="radio" aria-checked={c.id === form.categoryId} onClick={() => set({ categoryId: c.id })}
                    className={cn('flex h-16 flex-col items-center justify-center gap-1.5 rounded-[10px] border px-1 text-xs',
                      c.id === form.categoryId && 'border-2 border-foreground')}>
                    <CategoryIcon icon={c.icon} color={c.color} className="size-6 bg-transparent!" />
                    <span className="max-w-full truncate">{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
            <AccountSelect id="txn-account" label={ui.transactionForm.account} value={form.accountId} accounts={accountChoices} onChange={(accountId) => set({ accountId })} />
          </>
        )}

        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3">
          <DateField id="txn-date" label={ui.transactionForm.date} value={form.date} onChange={(date) => set({ date })} />
          <div className="grid gap-1.5">
            <Label htmlFor="txn-time">{ui.transactionForm.time}</Label>
            <Input id="txn-time" type="time" className="tabular-nums" value={form.time} onChange={(e) => set({ time: e.target.value })} />
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="txn-note">{ui.transactionForm.note}</Label>
          <Input id="txn-note" maxLength={200} value={form.note} onChange={(e) => set({ note: e.target.value })} />
        </div>
      </div>

      <SheetFooter className="flex-row items-center gap-2 border-t px-6 py-4">
        <Button type="submit" disabled={!valid || saving}>
          {ui.common.save} <kbd className="rounded border border-current px-1 text-[11px] opacity-70">Ctrl ↵</kbd>
        </Button>
        {!editing && (
          <Button type="submit" name="another" variant="outline" disabled={!valid}>{ui.transactionForm.saveAndAdd}</Button>
        )}
        <Button type="button" variant="ghost" className="ml-auto text-muted-foreground" onClick={onCancel}>{ui.common.cancel}</Button>
      </SheetFooter>
    </form>
  )
}

function initialForm(from: Partial<SaveTransaction> | undefined, accounts: Account[], categories: Category[]): Form {
  const last = readLastUsed()
  const now = ledgerNow()
  const type = from?.type ?? 'Expense'
  const active = (id: string | undefined, list: { id: string; isArchived: boolean }[]) =>
    usable(list).some((x) => x.id === id) ? id : undefined
  return {
    type,
    amount: from?.amount ?? '',
    accountId: from?.accountId ?? active(last.accountId, accounts) ?? accounts.find((a) => !a.isArchived)?.id ?? '',
    toAccountId: from?.toAccountId ?? '',
    categoryId: from?.categoryId ?? (type === 'Transfer' ? undefined : active(last[type], categories)) ?? '',
    date: from?.date ?? now.date,
    time: from?.time?.slice(0, 5) ?? now.time,
    note: from?.note ?? '',
    fee: from?.fee ?? '',
  }
}

function AccountSelect({ id, label, value, accounts, onChange }:
  { id: string; label: string; value: string; accounts: Account[]; onChange: (id: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full"><SelectValue placeholder={ui.transactionForm.chooseAccount} /></SelectTrigger>
        <SelectContent>
          {accounts.map((a) => (
            <SelectItem key={a.id} value={a.id}>
              {a.name}
              <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">
                {ui.accounts.types[a.type]} · {formatMoney(a.balance)}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function AllCategories({ categories, onPick }: { categories: Category[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="link" size="sm" className="h-auto p-0 text-[13px] text-muted-foreground">{ui.transactionForm.allCategories}</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0">
        <Command>
          <CommandInput placeholder={ui.transactionForm.searchCategories} />
          <CommandList>
            <CommandEmpty>{ui.transactionForm.noCategory}</CommandEmpty>
            {categories.map((c) => (
              <CommandItem key={c.id} value={c.name} onSelect={() => { onPick(c.id); setOpen(false) }}>
                <CategoryIcon icon={c.icon} color={c.color} className="size-6" />
                {c.name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
