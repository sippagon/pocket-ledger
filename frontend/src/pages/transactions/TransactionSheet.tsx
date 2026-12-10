import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { StarIcon, XIcon } from 'lucide-react'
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
import { useIsMobile } from '@/hooks/use-mobile'
import type { Account } from '@/lib/api/accounts'
import type { Category } from '@/lib/api/categories'
import {
  draftOf, useDeleteTemplate, useSaveRecurring, useSaveTemplate, useTemplates, type Draft, type RecurringRule, type RepeatFrequency,
  type Schedule,
} from '@/lib/api/planning'
import {
  useDeleteTransaction, useSaveTransaction, type SaveTransaction, type Transaction,
  type TransactionType,
} from '@/lib/api/transactions'
import { formatMoney, isMoneyInput } from '@/lib/money'
import { ledgerNow } from '@/lib/period'
import { cn } from '@/lib/utils'
import { ui } from '@/lib/i18n'

/**
 * Edit an existing transaction, or start a new one (optionally from a template, e.g. Duplicate). A new one can repeat,
 * which saves a recurring rule instead; `rule` edits one, `repeat` starts a new one already repeating.
 */
export type SheetRequest = { transaction?: Transaction; template?: Partial<SaveTransaction>; rule?: RecurringRule; repeat?: RepeatFrequency }

const FREQUENCIES = Object.keys(ui.recurring.frequencies) as RepeatFrequency[]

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
  /** '' = doesn't repeat. */
  repeat: RepeatFrequency | ''
  interval: string
  endDate: string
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

  const saveRule = useSaveRecurring()
  const saveTemplate = useSaveTemplate()

  /** Returns at once for new rows: they're optimistic (§7.4), so the sheet doesn't wait for the API. Rules wait. */
  const submit = (body: SaveTransaction, addAnother: boolean, schedule?: Schedule) => {
    if (schedule) {
      saveRule.mutate({ id: request?.rule?.id, ...draftOf(body), ...schedule }, {
        onSuccess: () => {
          toast.success(ui.transactionForm.ruleSaved)
          onClose()
        },
      })
      return
    }
    const editing = request?.transaction
    if (editing) {
      save.mutate({ id: editing.id, version: editing.version, ...body }, { onSuccess: onClose })
      return
    }
    save.mutate({ id: crypto.randomUUID(), ...body })
    if (!addAnother) onClose()
  }

  // Phone: a bottom sheet over most of the screen; wider screens: the 440 px side panel (§9.4 S3).
  const phone = useIsMobile()
  return (
    <Sheet open={!!request} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side={phone ? 'bottom' : 'right'}
        className="gap-0 data-[side=bottom]:h-[92dvh] data-[side=bottom]:rounded-t-2xl data-[side=right]:w-[440px] data-[side=right]:sm:max-w-[440px]">
        {request && (
          <TransactionForm key={request.transaction?.id ?? request.rule?.id ?? 'new'} request={request}
            saving={(save.isPending && !!request.transaction) || saveRule.isPending} onSubmit={submit} onCancel={onClose}
            onSaveTemplate={(body) => saveTemplate.mutate({ ...draftOf(body), name: templateName(body, lookups) },
              { onSuccess: () => toast.success(ui.transactionForm.templateSaved) })}
            {...lookups} />
        )}
      </SheetContent>
    </Sheet>
  )
}

type FormProps = Lookups & {
  request: SheetRequest
  saving: boolean
  onSubmit: (body: SaveTransaction, addAnother: boolean, schedule?: Schedule) => void
  onSaveTemplate: (body: SaveTransaction) => void
  onCancel: () => void
}

function TransactionForm({ request, saving, onSubmit, onSaveTemplate, onCancel, accounts, categories }: FormProps) {
  const editing = request.transaction
  const rule = request.rule
  const [form, setForm] = useState(() => initialForm(request, accounts, categories))
  const amountInput = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))

  const isTransfer = form.type === 'Transfer'
  const kind = kindOf(form.type)
  const accountChoices = usable(accounts, editing?.accountId, editing?.toAccountId)
  const categoryChoices = usable(categories.filter((c) => c.kind === kind), editing?.categoryId).toSorted((a, b) => a.sortOrder - b.sortOrder)
  const selected = categoryChoices.find((c) => c.id === form.categoryId)
  const grid = categoryChoices.slice(0, 8)
  if (selected && !grid.includes(selected)) grid.splice(7, 1, selected)

  const repeats = form.repeat !== ''
  const feeOk = form.fee === '' || isMoneyInput(form.fee)
  const intervalOk = /^\d{1,3}$/.test(form.interval) && Number(form.interval) >= 1 && Number(form.interval) <= 365
  const scheduleOk = !repeats || (intervalOk && (form.endDate === '' || form.endDate >= form.date))
  const valid = isMoneyInput(form.amount) && Number(form.amount) > 0 && !!form.accountId && !!form.date && !!form.time && feeOk && scheduleOk
    && (isTransfer ? !!form.toAccountId && form.toAccountId !== form.accountId : !!selected)

  const changeType = (value: string) => {
    const type = value as TransactionType
    if (!type || type === form.type) return
    const nextKind = kindOf(type)
    set({ type, categoryId: nextKind === kind ? form.categoryId : readLastUsed()[nextKind] ?? '' })
  }

  const body = (): SaveTransaction => ({
      type: form.type,
      date: form.date,
      time: `${form.time}:00`,
      amount: form.amount,
      accountId: form.accountId,
      toAccountId: isTransfer ? form.toAccountId : null,
      categoryId: isTransfer ? null : form.categoryId,
      note: form.note.trim() || null,
      fee: isTransfer && form.fee && Number(form.fee) > 0 ? form.fee : null,
  })

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!valid) return
    const addAnother = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'another'
    localStorage.setItem(LAST_USED, JSON.stringify({ ...readLastUsed(), accountId: form.accountId, ...(isTransfer ? {} : { [kind]: form.categoryId }) }))
    const schedule = form.repeat === '' ? undefined : {
      frequency: form.repeat, interval: Number(form.interval), startDate: form.date, time: `${form.time}:00`, endDate: form.endDate || null,
    }
    onSubmit(body(), addAnother, schedule)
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
      <SheetHeader className="gap-1 px-4 pt-5 pb-4 md:px-6">
        <SheetTitle className="text-[17px]">
          {editing ? ui.transactionForm.editTitle : rule ? ui.transactionForm.editRuleTitle : repeats ? ui.transactionForm.newRuleTitle : ui.transactionForm.newTitle}
        </SheetTitle>
        <SheetDescription>{editing ? ui.transactionForm.editHint : repeats ? ui.transactionForm.ruleHint : ui.transactionForm.newHint}</SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-auto px-4 pb-5 md:px-6">
        {!editing && !rule && <TemplateChips onPick={(t) => set(fieldsOf(t))} />}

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
          <DateField id="txn-date" label={repeats ? ui.transactionForm.starts : ui.transactionForm.date} value={form.date} onChange={(date) => set({ date })} />
          <div className="grid gap-1.5">
            <Label htmlFor="txn-time">{ui.transactionForm.time}</Label>
            <Input id="txn-time" type="time" className="tabular-nums" value={form.time} onChange={(e) => set({ time: e.target.value })} />
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="txn-note">{ui.transactionForm.note}</Label>
          <Input id="txn-note" maxLength={200} value={form.note} onChange={(e) => set({ note: e.target.value })} />
        </div>

        {!editing && (
          <div className="grid gap-3">
            <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="txn-repeat">{ui.transactionForm.repeat}</Label>
                <Select value={form.repeat || 'never'} onValueChange={(v) => set({ repeat: v === 'never' ? '' : v as RepeatFrequency })}>
                  <SelectTrigger id="txn-repeat" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {!rule && <SelectItem value="never">{ui.transactionForm.never}</SelectItem>}
                    {FREQUENCIES.map((f) => <SelectItem key={f} value={f}>{ui.recurring.frequencies[f]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {repeats && (
                <div className="grid gap-1.5">
                  <Label htmlFor="txn-interval">{ui.transactionForm.every}</Label>
                  <div className="flex items-center gap-2">
                    <Input id="txn-interval" inputMode="numeric" className="w-16 tabular-nums" value={form.interval}
                      aria-invalid={!intervalOk} onChange={(e) => set({ interval: e.target.value.trim() })} />
                    <span className="text-sm text-muted-foreground">{ui.recurring.units[form.repeat as RepeatFrequency](Number(form.interval) || 1)}</span>
                  </div>
                </div>
              )}
            </div>
            {repeats && (
              <div className="grid gap-1.5">
                <Label htmlFor="txn-end">{ui.transactionForm.until} <span className="font-normal text-muted-foreground">{ui.transactionForm.optional}</span></Label>
                <Input id="txn-end" type="date" className="w-44 tabular-nums" value={form.endDate} min={form.date}
                  aria-invalid={form.endDate !== '' && form.endDate < form.date} onChange={(e) => set({ endDate: e.target.value })} />
              </div>
            )}
          </div>
        )}

        {!rule && (
          <Button type="button" variant="link" size="sm" disabled={!valid} className="h-auto self-start p-0 text-[13px] text-muted-foreground"
            onClick={() => onSaveTemplate(body())}>
            <StarIcon /> {ui.transactionForm.saveTemplate}
          </Button>
        )}
      </div>

      {/* Phone: Save and Save & add another share the row as large buttons; the sheet's ✕ cancels. */}
      <SheetFooter className="flex-row items-center gap-2 border-t px-4 py-4 max-md:pb-6 md:px-6 max-md:[&>button]:h-12 max-md:[&>button]:flex-1">
        <Button type="submit" disabled={!valid || saving}>
          {ui.common.save} <kbd className="rounded border border-current px-1 text-[11px] opacity-70 max-md:hidden">Ctrl ↵</kbd>
        </Button>
        {!editing && !repeats && (
          <Button type="submit" name="another" variant="outline" disabled={!valid}>{ui.transactionForm.saveAndAdd}</Button>
        )}
        <Button type="button" variant="ghost" className="ml-auto text-muted-foreground max-md:hidden" onClick={onCancel}>{ui.common.cancel}</Button>
      </SheetFooter>
    </form>
  )
}

function initialForm(request: SheetRequest, accounts: Account[], categories: Category[]): Form {
  const { rule } = request
  const from = request.transaction ?? request.template ?? (rule && { ...rule, date: rule.startDate })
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
    repeat: rule?.frequency ?? request.repeat ?? '',
    interval: String(rule?.interval ?? 1),
    endDate: rule?.endDate ?? '',
  }
}

/** A template's fields as form values (date, time and repeat stay as they are). */
function fieldsOf(d: Partial<SaveTransaction>): Partial<Form> {
  return {
    type: d.type, amount: d.amount ?? '', accountId: d.accountId ?? '', toAccountId: d.toAccountId ?? '',
    categoryId: d.categoryId ?? '', note: d.note ?? '', fee: d.fee ?? '',
  }
}

/** "Latte", else the category, else "KBank → TrueMoney". */
function templateName(t: SaveTransaction, { accounts, categories }: Lookups): string {
  const name = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? '—'
  const label = t.note ?? (t.categoryId ? categories.find((c) => c.id === t.categoryId)?.name : `${name(t.accountId)} → ${name(t.toAccountId)}`)
  return (label ?? ui.transactionForm.template).slice(0, 60)
}

/** Saved templates as chips; picking one fills the form, × deletes it. */
function TemplateChips({ onPick }: { onPick: (t: Draft) => void }) {
  const templates = useTemplates().data ?? []
  const remove = useDeleteTemplate()
  if (templates.length === 0) return null
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{ui.transactionForm.templates}</span>
      <div className="flex flex-wrap gap-1.5">
        {templates.map((t) => (
          <span key={t.id} className="flex items-center rounded-full border text-[13px]">
            <button type="button" className="py-1 pr-1 pl-3 hover:underline" onClick={() => onPick(t)}>
              {t.name} <span className="text-muted-foreground tabular-nums">{formatMoney(t.amount)}</span>
            </button>
            <button type="button" aria-label={ui.transactionForm.deleteTemplate(t.name)} onClick={() => remove.mutate(t.id)}
              className="mr-1 flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <XIcon className="size-3" />
            </button>
          </span>
        ))}
      </div>
    </div>
  )
}

function AccountSelect({ id, label, value, accounts, onChange }:
  { id: string; label: string; value: string; accounts: Account[]; onChange: (id: string) => void }) {
  return (
    // min-w-0 lets the box shrink in the From/To grid; the box shows only the name, the list adds type and balance.
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full min-w-0">
          <SelectValue placeholder={ui.transactionForm.chooseAccount}>
            <span className="truncate">{accounts.find((a) => a.id === value)?.name}</span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-72">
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
