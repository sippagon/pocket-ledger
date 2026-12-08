import { useState, type FormEvent } from 'react'
import { LogOutIcon, RotateCcwIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/AppShell'
import { CopyButton } from '@/components/CopyButton'
import { UserIdentity } from '@/components/UserIdentity'
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { signOut } from '@/lib/auth/msal'
import { useMe, useResetData, useUpdateSettings, type DayOfWeek } from '@/lib/api/me'
import { formatMoney } from '@/lib/money'
import { ledgerNow, periodContaining, periodLabel, shortDate } from '@/lib/period'
import { useTheme, type ThemeChoice } from '@/lib/theme'

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1)

/** S8 (§9.4): ledger preferences saved to the account; theme saved in this browser. */
export function SettingsPage() {
  const { data: me } = useMe()
  const update = useUpdateSettings()
  const { theme, setTheme } = useTheme()
  const [weekStart, setWeekStart] = useState<DayOfWeek>(me?.settings.weekStart ?? 'Monday')
  const [startDay, setStartDay] = useState(me?.settings.monthStartDay ?? 1)
  const example = periodContaining(ledgerNow().date, startDay)
  const changed = weekStart !== me?.settings.weekStart || startDay !== me?.settings.monthStartDay

  const save = (e: FormEvent) => {
    e.preventDefault()
    update.mutate({ weekStart, monthStartDay: startDay }, { onSuccess: () => toast.success('Settings saved') })
  }

  return (
    <>
      <PageHeader title="Settings" />
      <main className="flex w-full max-w-2xl flex-col gap-5 p-6">
        <Card>
          <form onSubmit={save} className="flex flex-col gap-6">
            <CardHeader>
              <CardTitle>Ledger</CardTitle>
              <CardDescription>How weeks and months are counted across Transactions and Stats.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <div className="grid gap-2">
                <Label htmlFor="settings-currency">Base currency</Label>
                <Input id="settings-currency" value={me?.settings.baseCurrency ?? 'THB'} readOnly disabled className="w-40" />
                <p className="text-xs text-muted-foreground">Thai baht only in this version.</p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="settings-week">First day of week</Label>
                <Select value={weekStart} onValueChange={(v) => setWeekStart(v as DayOfWeek)}>
                  <SelectTrigger id="settings-week" className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Monday">Monday</SelectItem>
                    <SelectItem value="Sunday">Sunday</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="settings-start-day">Month start day</Label>
                <Select value={String(startDay)} onValueChange={(v) => setStartDay(Number(v))}>
                  <SelectTrigger id="settings-start-day" className="w-40"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper" className="max-h-72">
                    {DAYS.map((d) => <SelectItem key={d} value={String(d)}>{d === 1 ? '1 (calendar month)' : d}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  Today falls in “{periodLabel(example)}”: {shortDate(example.from)} – {shortDate(example.to)}.
                </p>
              </div>
            </CardContent>
            <CardFooter className="justify-end">
              <Button type="submit" disabled={!changed || update.isPending}>Save</Button>
            </CardFooter>
          </form>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Saved in this browser.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <div className="grid gap-2">
              <Label id="settings-theme">Theme</Label>
              <ToggleGroup type="single" value={theme} onValueChange={(t) => t && setTheme(t as ThemeChoice)} aria-labelledby="settings-theme"
                spacing={1} className="grid w-72 grid-cols-3 rounded-lg bg-muted p-[3px]">
                {(['light', 'dark', 'system'] as const).map((t) => (
                  <ToggleGroupItem key={t} value={t} className="h-8 rounded-md capitalize data-[state=on]:bg-background data-[state=on]:font-semibold data-[state=on]:shadow-sm">
                    {t}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="grid gap-1">
              <span className="text-sm font-medium">Number format</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {formatMoney('1234567.89')} · {formatMoney('-1250', { signed: true })} · {formatMoney('45000', { signed: true })}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Signed in with your personal Microsoft account.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <UserIdentity name={me?.name} email={me?.email} />
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Object ID</span>
              <div className="flex items-center gap-2">
                <code className="rounded-md bg-muted px-2 py-1 font-mono text-xs">{me?.objectId}</code>
                <CopyButton value={me?.objectId ?? ''} />
              </div>
            </div>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={() => void signOut()}><LogOutIcon /> Sign out</Button>
          </CardFooter>
        </Card>

        <ResetCard />
      </main>
    </>
  )
}

/** Danger zone: wipes the ledger and starts over. Typing RESET keeps it from happening by accident. */
function ResetCard() {
  const reset = useResetData()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const close = (next: boolean) => {
    setOpen(next)
    if (!next) setTyped('')
  }

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle>Reset data</CardTitle>
        <CardDescription>
          Permanently delete all transactions (Trash included), accounts, categories and import history, and start over with
          the default categories and settings. Export first if you want a copy.
        </CardDescription>
      </CardHeader>
      <CardFooter>
        <Button variant="destructive" onClick={() => setOpen(true)}><RotateCcwIcon /> Reset all data…</Button>
      </CardFooter>

      <AlertDialog open={open} onOpenChange={close}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset all data?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything in your ledger is deleted for good: it can’t be undone, and imports can’t be undone afterwards either.
              Type RESET to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type RESET to confirm" autoComplete="off" placeholder="RESET" />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={typed !== 'RESET' || reset.isPending}
              onClick={() => reset.mutate(undefined, {
                onSuccess: () => {
                  close(false)
                  toast.success('All data was reset')
                  navigate('/')
                },
              })}>
              {reset.isPending ? 'Resetting…' : 'Reset all data'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
