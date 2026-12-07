import { useState } from 'react'
import Decimal from 'decimal.js'
import { CreditCardIcon, InfoIcon, LandmarkIcon, MoreHorizontalIcon, PlusIcon, WalletIcon, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/client'
import {
  ACCOUNT_TYPE_LABELS, useAccounts, useArchiveAccount, useDeleteAccount, type Account, type AccountType,
} from '@/lib/api/accounts'
import { formatMoney, sumMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { AccountDialog } from './AccountDialog'

const GROUPS: { type: AccountType; icon: LucideIcon; noun: [string, string] }[] = [
  { type: 'Bank', icon: LandmarkIcon, noun: ['account', 'accounts'] },
  { type: 'CreditCard', icon: CreditCardIcon, noun: ['card', 'cards'] },
  { type: 'EWallet', icon: WalletIcon, noun: ['wallet', 'wallets'] },
]

function SummaryCard({ label, value, hint, className }: { label: string; value: string; hint: string; className?: string }) {
  return (
    <Card className="gap-1.5 px-5 py-[18px]">
      <span className="text-[13px] text-muted-foreground">{label}</span>
      <span className={cn('text-2xl font-semibold tracking-tight tabular-nums', className)}>{value}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </Card>
  )
}

type RowProps = { account: Account; onEdit: () => void; onArchive: () => void; onDelete: () => void }

function AccountRow({ account, onEdit, onArchive, onDelete }: RowProps) {
  const balance = new Decimal(account.balance)
  const isCard = account.type === 'CreditCard'
  const owed = new Decimal(account.owed ?? 0)
  const usedPct = isCard && account.creditLimit ? owed.div(account.creditLimit).times(100) : null

  const meta = isCard && account.creditLimit
    ? `Limit ${formatMoney(account.creditLimit)}`
    : `${ACCOUNT_TYPE_LABELS[account.type]} · ${account.includeInNetWorth ? 'included in net worth' : 'not in net worth'}`
  // B7/B10: a card shows what you owe, or a credit balance after a refund or overpayment.
  const [shown, label, tone] = !isCard
    ? [formatMoney(balance), 'Balance', balance.lt(0) ? 'text-negative' : '']
    : balance.gt(0)
      ? [formatMoney(balance), 'Credit balance', 'text-positive']
      : [formatMoney(owed), 'Owed', owed.isZero() ? '' : 'text-expense']

  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_260px_160px_32px] items-center gap-4 border-t px-4 py-3', account.isArchived && 'opacity-60')}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{account.name}{account.isArchived && ' (archived)'}</span>
        <span className="truncate text-xs text-muted-foreground">{meta}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {usedPct && (
          <>
            <Progress value={Math.min(100, usedPct.toNumber())} className="h-1.5" aria-label="Credit used" />
            <span className="text-xs text-muted-foreground tabular-nums">
              {usedPct.toFixed(1)}% used · {formatMoney(account.availableCredit ?? 0)} available
            </span>
          </>
        )}
      </div>
      <div className="flex flex-col items-end gap-0.5">
        <span className={cn('text-[15px] font-semibold tabular-nums', tone)}>{shown}</span>
        <span className="text-xs text-muted-foreground">{label}</span>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={`Actions for ${account.name}`}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>Edit</DropdownMenuItem>
          <DropdownMenuItem onSelect={onArchive}>{account.isArchived ? 'Unarchive' : 'Archive'}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export function AccountsPage() {
  const { data: accounts, isPending } = useAccounts()
  const archive = useArchiveAccount()
  const remove = useDeleteAccount()
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [confirm, setConfirm] = useState<{ account: Account; message: string } | null>(null)
  const [deleting, setDeleting] = useState<Account | null>(null)

  // §5.4: net worth counts active accounts that are included in it.
  const counted = (accounts ?? []).filter((a) => !a.isArchived && a.includeInNetWorth).map((a) => new Decimal(a.balance))
  const assets = sumMoney(counted.filter((b) => b.isPositive()))
  const liabilities = sumMoney(counted.filter((b) => b.isNegative())).abs()
  const netWorth = assets.minus(liabilities)
  const visible = (accounts ?? []).filter((a) => showArchived || !a.isArchived)

  const toggleArchive = (account: Account, force = false) =>
    archive.mutate(
      { id: account.id, archive: !account.isArchived, force },
      {
        onSuccess: () => toast.success(`${account.name} ${account.isArchived ? 'unarchived' : 'archived'}`),
        onError: (error) =>
          error instanceof ApiError && error.status === 409
            ? setConfirm({ account, message: error.message }) // B9: still holds money
            : toast.error(error.message),
      },
    )

  return (
    <>
      <PageHeader title="Accounts">
        <span className="text-[13px] text-muted-foreground">Balances as of today</span>
        <Button onClick={() => setEditing('new')}><PlusIcon /> Add account</Button>
      </PageHeader>

      <main className="flex w-full flex-col gap-5 p-6">
        <div className="grid grid-cols-3 gap-4">
          <SummaryCard label="Assets" value={formatMoney(assets)} hint="Positive balances" />
          <SummaryCard label="Liabilities" value={formatMoney(liabilities)} hint="Owed on credit cards and overdrafts"
            className={liabilities.isZero() ? undefined : 'text-expense'} />
          <SummaryCard label="Net worth" value={formatMoney(netWorth)}
            hint={netWorth.isNegative() ? 'Assets − liabilities · you owe more than you have' : 'Assets − liabilities'}
            className={netWorth.isNegative() ? 'text-negative' : 'text-positive'} />
        </div>

        <div className="flex items-center justify-end gap-2">
          <Switch id="show-archived-accounts" checked={showArchived} onCheckedChange={setShowArchived} />
          <Label htmlFor="show-archived-accounts">Show archived</Label>
        </div>

        {isPending && <Skeleton className="h-40 w-full rounded-xl" />}

        {!isPending && visible.length === 0 && (
          <Card className="items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">No accounts yet.</p>
            <Button onClick={() => setEditing('new')}><PlusIcon /> Add account</Button>
          </Card>
        )}

        {GROUPS.map(({ type, icon: Icon, noun }) => {
          const rows = visible.filter((a) => a.type === type)
          if (rows.length === 0) return null
          const total = sumMoney(rows.filter((a) => !a.isArchived).map((a) => a.balance))
          return (
            <section key={type} className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center gap-2.5 bg-muted px-4 py-3">
                <Icon className="size-4" aria-hidden />
                <h2 className="text-sm font-semibold">{ACCOUNT_TYPE_LABELS[type]}</h2>
                <span className="text-xs text-muted-foreground">{rows.length} {noun[rows.length === 1 ? 0 : 1]}</span>
                <span className={cn('ml-auto text-sm font-semibold tabular-nums', total.isNegative() && 'text-expense')}>
                  {formatMoney(total)}
                </span>
              </div>
              {rows.map((account) => (
                <AccountRow key={account.id} account={account}
                  onEdit={() => setEditing(account)} onArchive={() => toggleArchive(account)}
                  onDelete={() => setDeleting(account)} />
              ))}
            </section>
          )
        })}

        <div className="flex items-start gap-2.5 rounded-xl border border-dashed px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Balance = opening balance + income − expense − transfers out + transfers in. Credit card balances are negative
            while you owe money; a refund or overpayment can make them positive (credit balance).
          </span>
        </div>
      </main>

      {editing && (
        <AccountDialog key={editing === 'new' ? 'new' : editing.id} open
          account={editing === 'new' ? undefined : editing} onOpenChange={(open) => !open && setEditing(null)} />
      )}

      <ConfirmDialog open={!!confirm} title={`Archive ${confirm?.account.name}?`} description={confirm?.message ?? ''}
        confirmLabel="Archive anyway" onConfirm={() => confirm && toggleArchive(confirm.account, true)}
        onClose={() => setConfirm(null)} />

      <ConfirmDialog open={!!deleting} destructive title={`Delete “${deleting?.name}”?`}
        description="Only an account no transaction uses (Trash included) can be deleted. This can't be undone."
        confirmLabel="Delete" onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => toast.success(`${deleting.name} deleted`) })} />
    </>
  )
}
