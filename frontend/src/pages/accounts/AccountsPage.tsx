import { useState } from 'react'
import Decimal from 'decimal.js'
import { CreditCardIcon, InfoIcon, LandmarkIcon, MoreHorizontalIcon, PlusIcon, WalletIcon, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { SummaryCard } from '@/components/SummaryCard'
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
  useAccounts, useArchiveAccount, useDeleteAccount, type Account, type AccountType,
} from '@/lib/api/accounts'
import { formatMoney, sumMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import { AccountDialog } from './AccountDialog'
import { ReconcileDialog } from './ReconcileDialog'
import { ui } from '@/lib/i18n'

const GROUPS: { type: AccountType; icon: LucideIcon }[] = [
  { type: 'Bank', icon: LandmarkIcon },
  { type: 'CreditCard', icon: CreditCardIcon },
  { type: 'EWallet', icon: WalletIcon },
]

type RowProps = { account: Account; onEdit: () => void; onReconcile: () => void; onArchive: () => void; onDelete: () => void }

function AccountRow({ account, onEdit, onReconcile, onArchive, onDelete }: RowProps) {
  const balance = new Decimal(account.balance)
  const isCard = account.type === 'CreditCard'
  const owed = new Decimal(account.owed ?? 0)
  const usedPct = isCard && account.creditLimit ? owed.div(account.creditLimit).times(100) : null

  const meta = isCard && account.creditLimit
    ? ui.accounts.limit(formatMoney(account.creditLimit))
    : ui.accounts.meta(ui.accounts.types[account.type], account.includeInNetWorth)
  // B7/B10: a card shows what you owe, or a credit balance after a refund or overpayment.
  const [shown, label, tone] = !isCard
    ? [formatMoney(balance), ui.accounts.balance, balance.lt(0) ? 'text-negative' : '']
    : balance.gt(0)
      ? [formatMoney(balance), ui.accounts.creditBalance, 'text-positive']
      : [formatMoney(owed), ui.accounts.owed, owed.isZero() ? '' : 'text-expense']

  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_auto_32px] items-center gap-x-4 gap-y-2 border-t px-4 py-3 md:grid-cols-[minmax(0,1fr)_260px_160px_32px]',
      account.isArchived && 'opacity-60')}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{account.name}{account.isArchived && ui.masterData.archivedSuffix}</span>
        <span className="truncate text-xs text-muted-foreground">{meta}</span>
      </div>
      {/* Phone: the credit usage bar goes on its own line under the row. */}
      <div className="flex flex-col gap-1.5 max-md:order-last max-md:empty:hidden max-md:col-span-3">
        {usedPct && (
          <>
            <Progress value={Math.min(100, usedPct.toNumber())} className="h-1.5" aria-label={ui.accounts.creditUsed} />
            <span className="text-xs text-muted-foreground tabular-nums">
              {ui.accounts.usage(usedPct.toFixed(1), formatMoney(account.availableCredit ?? 0))}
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
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={ui.masterData.actionsFor(account.name)}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit}>{ui.common.edit}</DropdownMenuItem>
          <DropdownMenuItem disabled={account.isArchived} onSelect={onReconcile}>{ui.reconcile.menu}</DropdownMenuItem>
          <DropdownMenuItem onSelect={onArchive}>{account.isArchived ? ui.masterData.unarchive : ui.masterData.archive}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>{ui.common.delete}</DropdownMenuItem>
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
  const [reconciling, setReconciling] = useState<Account | null>(null)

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
        onSuccess: () => toast.success(ui.masterData.archivedToast(account.name, !account.isArchived)),
        onError: (error) =>
          error instanceof ApiError && error.status === 409
            ? setConfirm({ account, message: error.message }) // B9: still holds money
            : toast.error(error.message),
      },
    )

  return (
    <>
      <PageHeader title={ui.accounts.title}>
        <span className="text-[13px] text-muted-foreground max-md:hidden">{ui.accounts.asOfToday}</span>
        <Button onClick={() => setEditing('new')}><PlusIcon /> {ui.accounts.add}</Button>
      </PageHeader>

      <PageBody>
        <div className="grid grid-cols-3 gap-2 md:gap-4">
          <SummaryCard label={ui.accounts.assets} value={formatMoney(assets)} hint={ui.accounts.assetsHint} />
          <SummaryCard label={ui.accounts.liabilities} value={formatMoney(liabilities)} hint={ui.accounts.liabilitiesHint}
            className={liabilities.isZero() ? undefined : 'text-expense'} />
          <SummaryCard label={ui.accounts.netWorth} value={formatMoney(netWorth)}
            hint={netWorth.isNegative() ? ui.accounts.netWorthNegativeHint : ui.accounts.netWorthHint}
            className={netWorth.isNegative() ? 'text-negative' : 'text-positive'} />
        </div>

        <div className="flex items-center justify-end gap-2">
          <Switch id="show-archived-accounts" checked={showArchived} onCheckedChange={setShowArchived} />
          <Label htmlFor="show-archived-accounts">{ui.masterData.showArchived}</Label>
        </div>

        {isPending && <Skeleton className="h-40 w-full rounded-xl" />}

        {!isPending && visible.length === 0 && (
          <Card className="items-center gap-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">{ui.accounts.empty}</p>
            <Button onClick={() => setEditing('new')}><PlusIcon /> {ui.accounts.add}</Button>
          </Card>
        )}

        {GROUPS.map(({ type, icon: Icon }) => {
          const rows = visible.filter((a) => a.type === type)
          if (rows.length === 0) return null
          const total = sumMoney(rows.filter((a) => !a.isArchived).map((a) => a.balance))
          return (
            <section key={type} className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center gap-2.5 bg-muted px-4 py-3">
                <Icon className="size-4" aria-hidden />
                <h2 className="text-sm font-semibold">{ui.accounts.types[type]}</h2>
                <span className="text-xs text-muted-foreground">{ui.accounts.groupCount[type](rows.length)}</span>
                <span className={cn('ml-auto text-sm font-semibold tabular-nums', total.isNegative() && 'text-expense')}>
                  {formatMoney(total)}
                </span>
              </div>
              {rows.map((account) => (
                <AccountRow key={account.id} account={account}
                  onEdit={() => setEditing(account)} onReconcile={() => setReconciling(account)} onArchive={() => toggleArchive(account)}
                  onDelete={() => setDeleting(account)} />
              ))}
            </section>
          )
        })}

        <div className="flex items-start gap-2.5 rounded-xl border border-dashed px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{ui.accounts.formula}</span>
        </div>
      </PageBody>

      {reconciling && <ReconcileDialog account={reconciling} onClose={() => setReconciling(null)} />}

      {editing && (
        <AccountDialog key={editing === 'new' ? 'new' : editing.id} open
          account={editing === 'new' ? undefined : editing} onOpenChange={(open) => !open && setEditing(null)} />
      )}

      <ConfirmDialog open={!!confirm} title={ui.accounts.archiveTitle(confirm?.account.name ?? '')} description={confirm?.message ?? ''}
        confirmLabel={ui.accounts.archiveAnyway} onConfirm={() => confirm && toggleArchive(confirm.account, true)}
        onClose={() => setConfirm(null)} />

      <ConfirmDialog open={!!deleting} destructive title={ui.masterData.deleteTitle(deleting?.name ?? '')}
        description={ui.accounts.deleteText}
        confirmLabel={ui.common.delete} onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => toast.success(ui.masterData.deleted(deleting.name)) })} />
    </>
  )
}
