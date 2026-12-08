import { useState } from 'react'
import { FileSpreadsheetIcon, FileTextIcon } from 'lucide-react'
import { toast } from 'sonner'
import { DateField } from '@/components/DateField'
import { PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { apiDownload } from '@/lib/api/client'
import { useMe } from '@/lib/api/me'
import { ledgerNow, periodContaining, periodOf, shiftPeriod } from '@/lib/period'
import { ImportHistory } from './ImportHistory'
import { ImportWizard } from './ImportWizard'

type Range = { from: string; to: string }

/** S7 (§9.4): the Money Manager import wizard (§8), export (§8.6) and import history with undo. */
export function ImportExportPage() {
  const startDay = useMe().data?.settings.monthStartDay ?? 1
  const current = periodContaining(ledgerNow().date, startDay)
  const presets: { label: string; range: Range }[] = [
    { label: 'This month', range: current },
    { label: 'Last 12 months', range: { from: shiftPeriod(current, -11, startDay).from, to: current.to } },
    { label: `Year ${current.year}`, range: { from: periodOf(current.year, 1, startDay).from, to: periodOf(current.year, 12, startDay).to } },
  ]
  const [range, setRange] = useState<Range>({ from: current.from, to: current.to })
  const [busy, setBusy] = useState<'csv' | 'xlsx' | null>(null)
  const valid = range.from <= range.to

  const download = async (format: 'csv' | 'xlsx') => {
    setBusy(format)
    try {
      await apiDownload(`/api/export?from=${range.from}&to=${range.to}&format=${format}`)
    } catch (error) {
      toast.error((error as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader title="Import / Export" />
      <main className="grid w-full grid-cols-2 items-start gap-5 p-6">
        <ImportWizard />

        <Card>
          <CardHeader>
            <CardTitle>Export</CardTitle>
            <CardDescription>All transactions in a date range. Trash is left out.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              {presets.map((p) => (
                <Button key={p.label} type="button" size="sm" variant={range.from === p.range.from && range.to === p.range.to ? 'secondary' : 'outline'}
                  onClick={() => setRange(p.range)}>
                  {p.label}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <DateField id="export-from" label="From" value={range.from} onChange={(from) => setRange((r) => ({ ...r, from }))} />
              <DateField id="export-to" label="To" value={range.to} onChange={(to) => setRange((r) => ({ ...r, to }))} />
            </div>
            {!valid && <p className="text-xs text-destructive">The end date is before the start date.</p>}
            <p className="text-xs text-muted-foreground">
              CSV opens in Excel with Thai text intact. XLSX also includes your accounts and categories.
            </p>
          </CardContent>
          <CardFooter className="gap-2">
            <Button disabled={!valid || !!busy} onClick={() => void download('csv')}><FileTextIcon /> {busy === 'csv' ? 'Preparing…' : 'Download CSV'}</Button>
            <Button variant="outline" disabled={!valid || !!busy} onClick={() => void download('xlsx')}>
              <FileSpreadsheetIcon /> {busy === 'xlsx' ? 'Preparing…' : 'Download XLSX'}
            </Button>
          </CardFooter>
        </Card>

        <ImportHistory />
      </main>
    </>
  )
}
