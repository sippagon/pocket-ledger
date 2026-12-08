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
import { ui } from '@/lib/i18n'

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
    update.mutate({ weekStart, monthStartDay: startDay }, { onSuccess: () => toast.success(ui.settings.saved) })
  }

  return (
    <>
      <PageHeader title={ui.settings.title} />
      <main className="grid w-full max-w-6xl items-start gap-5 p-6 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <Card>
            <form onSubmit={save} className="flex flex-col gap-6">
              <CardHeader>
                <CardTitle>{ui.settings.ledger}</CardTitle>
                <CardDescription>{ui.settings.ledgerHint}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-5">
                <div className="grid gap-2">
                  <Label htmlFor="settings-currency">{ui.settings.currency}</Label>
                  <Input id="settings-currency" value={me?.settings.baseCurrency ?? 'THB'} readOnly disabled className="w-40" />
                  <p className="text-xs text-muted-foreground">{ui.settings.currencyHint}</p>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="settings-week">{ui.settings.weekStart}</Label>
                  <Select value={weekStart} onValueChange={(v) => setWeekStart(v as DayOfWeek)}>
                    <SelectTrigger id="settings-week" className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Monday">{ui.settings.days.Monday}</SelectItem>
                      <SelectItem value="Sunday">{ui.settings.days.Sunday}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="settings-start-day">{ui.settings.monthStart}</Label>
                  <Select value={String(startDay)} onValueChange={(v) => setStartDay(Number(v))}>
                    <SelectTrigger id="settings-start-day" className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent position="popper" className="max-h-72">
                      {DAYS.map((d) => <SelectItem key={d} value={String(d)}>{d === 1 ? ui.settings.calendarMonth : d}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground" aria-live="polite">
                    {ui.settings.todayIn(periodLabel(example), shortDate(example.from), shortDate(example.to))}
                  </p>
                </div>
              </CardContent>
              <CardFooter className="justify-end">
                <Button type="submit" disabled={!changed || update.isPending}>{ui.common.save}</Button>
              </CardFooter>
            </form>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.appearance}</CardTitle>
              <CardDescription>{ui.settings.inThisBrowser}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <div className="grid gap-2">
                <Label id="settings-theme">{ui.theme.label}</Label>
                <ToggleGroup type="single" value={theme} onValueChange={(t) => t && setTheme(t as ThemeChoice)} aria-labelledby="settings-theme"
                  spacing={1} className="grid w-72 grid-cols-3 rounded-lg bg-muted p-[3px]">
                  {(['light', 'dark', 'system'] as const).map((t) => (
                    <ToggleGroupItem key={t} value={t} className="h-8 rounded-md capitalize data-[state=on]:bg-background data-[state=on]:font-semibold data-[state=on]:shadow-sm">
                      {ui.theme.choices[t]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="grid gap-1">
                <span className="text-sm font-medium">{ui.settings.numberFormat}</span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {formatMoney('1234567.89')} · {formatMoney('-1250', { signed: true })} · {formatMoney('45000', { signed: true })}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Account and the danger zone on the right; ledger and appearance on the left. */}
        <div className="flex flex-col gap-5">

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.account}</CardTitle>
              <CardDescription>{ui.settings.accountHint}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <UserIdentity name={me?.name} email={me?.email} />
              <div className="grid gap-1.5">
                <span className="text-sm font-medium">{ui.settings.objectId}</span>
                <div className="flex items-center gap-2">
                  <code className="rounded-md bg-muted px-2 py-1 font-mono text-xs">{me?.objectId}</code>
                  <CopyButton value={me?.objectId ?? ''} />
                </div>
              </div>
            </CardContent>
            <CardFooter>
              <Button variant="outline" onClick={() => void signOut()}><LogOutIcon /> {ui.common.signOut}</Button>
            </CardFooter>
          </Card>

          <ResetCard />
        </div>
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
        <CardTitle>{ui.settings.reset}</CardTitle>
        <CardDescription>{ui.settings.resetHint}</CardDescription>
      </CardHeader>
      <CardFooter>
        <Button variant="destructive" onClick={() => setOpen(true)}><RotateCcwIcon /> {ui.settings.resetButton}</Button>
      </CardFooter>

      <AlertDialog open={open} onOpenChange={close}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ui.settings.resetTitle}</AlertDialogTitle>
            <AlertDialogDescription>{ui.settings.resetText}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={ui.settings.resetConfirmLabel} autoComplete="off" placeholder="RESET" />
          <AlertDialogFooter>
            <AlertDialogCancel>{ui.common.cancel}</AlertDialogCancel>
            <Button variant="destructive" disabled={typed !== 'RESET' || reset.isPending}
              onClick={() => reset.mutate(undefined, {
                onSuccess: () => {
                  close(false)
                  toast.success(ui.settings.resetDone)
                  navigate('/')
                },
              })}>
              {reset.isPending ? ui.settings.resetting : ui.settings.resetConfirm}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
