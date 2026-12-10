import { useState } from 'react'
import { FileSpreadsheetIcon, FileTextIcon } from 'lucide-react'
import { toast } from 'sonner'
import { DateField } from '@/components/DateField'
import { PageBody, PageHeader } from '@/components/layout/AppShell'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { apiDownload } from '@/lib/api/client'
import { useMe } from '@/lib/api/me'
import { ledgerNow, periodContaining, periodOf, shiftPeriod } from '@/lib/period'
import { ImportHistory } from './ImportHistory'
import { ImportWizard } from './ImportWizard'
import { ui } from '@/lib/i18n'

type Range = { from: string; to: string }

/** S7 (§9.4): the Money Manager import wizard (§8), export (§8.6) and import history with undo. */
export function ImportExportPage() {
  const startDay = useMe().data?.settings.monthStartDay ?? 1
  const current = periodContaining(ledgerNow().date, startDay)
  const presets: { label: string; range: Range }[] = [
    { label: ui.importExport.thisMonth, range: current },
    { label: ui.importExport.last12Months, range: { from: shiftPeriod(current, -11, startDay).from, to: current.to } },
    { label: ui.common.year(current.year), range: { from: periodOf(current.year, 1, startDay).from, to: periodOf(current.year, 12, startDay).to } },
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
      <PageHeader title={ui.importExport.title} />
      <PageBody className="grid items-start lg:grid-cols-2">
        <ImportWizard />

        <Card>
          <CardHeader>
            <CardTitle>{ui.importExport.export}</CardTitle>
            <CardDescription>{ui.importExport.exportHint}</CardDescription>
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
              <DateField id="export-from" label={ui.importExport.from} value={range.from} onChange={(from) => setRange((r) => ({ ...r, from }))} />
              <DateField id="export-to" label={ui.importExport.to} value={range.to} onChange={(to) => setRange((r) => ({ ...r, to }))} />
            </div>
            {!valid && <p className="text-xs text-destructive">{ui.importExport.endBeforeStart}</p>}
            <p className="text-xs text-muted-foreground">{ui.importExport.formatsHint}</p>
          </CardContent>
          <CardFooter className="gap-2">
            <Button disabled={!valid || !!busy} onClick={() => void download('csv')}><FileTextIcon /> {busy === 'csv' ? ui.importExport.preparing : ui.importExport.downloadCsv}</Button>
            <Button variant="outline" disabled={!valid || !!busy} onClick={() => void download('xlsx')}>
              <FileSpreadsheetIcon /> {busy === 'xlsx' ? ui.importExport.preparing : ui.importExport.downloadXlsx}
            </Button>
          </CardFooter>
        </Card>

        <ImportHistory />
      </PageBody>
    </>
  )
}
