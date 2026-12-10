import { useState, type DragEvent, type ReactNode } from 'react'
import { AlertTriangleIcon, CheckCircle2Icon, FileSpreadsheetIcon, UploadIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAccounts, type AccountType } from '@/lib/api/accounts'
import { useCategories, type CategoryKind } from '@/lib/api/categories'
import {
  useImportCommit, useImportPlan, usePreviewImport, type AccountDecision, type CategoryDecision, type ImportMode, type ImportPlan, type ImportPreview,
} from '@/lib/api/imports'
import { formatMoney } from '@/lib/money'
import { shortDate } from '@/lib/period'
import { cn } from '@/lib/utils'
import { ui } from '@/lib/i18n'

type Step = 'upload' | 'map' | 'review' | 'done'
const STEPS = ['upload', 'map', 'review'] as const
const MODES: ImportMode[] = ['Merge', 'ReplaceRange', 'ReplaceAll']
const short = (date: string | null) => (date ? shortDate(date) : '—')
// Select values: an existing id, or one of these.
const CREATE = 'create'
const EXCLUDE = 'exclude'

/** S7 (§9.4): Upload → Map accounts & categories → Review & import. Nothing is saved before the last button. */
export function ImportWizard() {
  const [step, setStep] = useState<Step>('upload')
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [accounts, setAccounts] = useState<AccountDecision[]>([])
  const [categories, setCategories] = useState<CategoryDecision[]>([])
  const [result, setResult] = useState<ImportPlan | null>(null)

  const start = (p: ImportPreview) => {
    setPreview(p)
    // Matches are used as found; the rest default to "create", new accounts as Bank (the export doesn't say which were Cash).
    setAccounts(p.accounts.map((a) => a.matchId ? { name: a.name, action: 'Existing', accountId: a.matchId } : { name: a.name, action: 'Create', type: 'Bank' }))
    setCategories(p.categories.map((c) => c.matchId
      ? { name: c.name, kind: c.kind!, action: 'Existing', categoryId: c.matchId }
      : { name: c.name, kind: c.kind!, action: 'Create' }))
    setStep('map')
  }
  const reset = () => {
    setPreview(null)
    setResult(null)
    setStep('upload')
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{ui.import.title}</CardTitle>
        <CardDescription>{ui.import.hint}</CardDescription>
        {step !== 'done' && (
          <ol className="mt-2 flex flex-wrap gap-2 text-xs" aria-label={ui.import.steps}>
            {STEPS.map((s, i) => (
              <li key={s} aria-current={s === step ? 'step' : undefined}
                className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1', s === step ? 'border-foreground font-medium' : 'text-muted-foreground')}>
                <span className="tabular-nums">{i + 1}</span> {ui.import.stepLabels[s]}
              </li>
            ))}
          </ol>
        )}
      </CardHeader>
      {step === 'upload' && <UploadStep onParsed={start} />}
      {step === 'map' && preview && (
        <MapStep preview={preview} accounts={accounts} categories={categories} onAccounts={setAccounts} onCategories={setCategories}
          onBack={reset} onNext={() => setStep('review')} />
      )}
      {step === 'review' && preview && (
        <ReviewStep preview={preview} accounts={accounts} categories={categories} onBack={() => setStep('map')}
          onDone={(plan) => { setResult(plan); setStep('done') }} />
      )}
      {step === 'done' && result && (
        <>
          <CardContent>
            <Alert>
              <CheckCircle2Icon />
              <AlertTitle>{ui.import.imported(result.new)}</AlertTitle>
              <AlertDescription>
                {ui.import.doneDetails(result.alreadyImported, result.toReplace, result.createdAccounts, result.createdCategories)}
              </AlertDescription>
            </Alert>
          </CardContent>
          <CardFooter className="gap-2">
            <Button asChild><Link to="/">{ui.import.openTransactions}</Link></Button>
            <Button variant="outline" onClick={reset}>{ui.import.another}</Button>
          </CardFooter>
        </>
      )}
    </Card>
  )
}

function UploadStep({ onParsed }: { onParsed: (p: ImportPreview) => void }) {
  const upload = usePreviewImport()
  const [file, setFile] = useState<File | null>(null)
  const [appendSubcategory, setAppendSubcategory] = useState(true)
  const [appendDescription, setAppendDescription] = useState(false)
  const [dragging, setDragging] = useState(false)

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0])
  }

  return (
    <>
      <CardContent className="grid gap-4">
        <label onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}
          className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center hover:bg-muted/50',
            dragging && 'border-foreground bg-muted/50')}>
          {file ? <FileSpreadsheetIcon className="size-6" aria-hidden /> : <UploadIcon className="size-6 text-muted-foreground" aria-hidden />}
          <span className="text-sm font-medium">{file ? file.name : ui.import.drop}</span>
          <span className="text-xs text-muted-foreground">{ui.import.dropHint}</span>
          <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <div className="flex flex-wrap gap-6">
          <div className="flex items-center gap-2">
            <Switch id="append-subcategory" checked={appendSubcategory} onCheckedChange={setAppendSubcategory} />
            <Label htmlFor="append-subcategory">{ui.import.appendSubcategory}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="append-description" checked={appendDescription} onCheckedChange={setAppendDescription} />
            <Label htmlFor="append-description">{ui.import.appendDescription}</Label>
          </div>
        </div>
      </CardContent>
      <CardFooter>
        <Button disabled={!file || upload.isPending}
          onClick={() => file && upload.mutate({ file, appendSubcategory, appendDescription }, { onSuccess: onParsed })}>
          {upload.isPending ? ui.import.reading : ui.import.continue}
        </Button>
      </CardFooter>
    </>
  )
}

function MapStep({ preview, accounts, categories, onAccounts, onCategories, onBack, onNext }: {
  preview: ImportPreview; accounts: AccountDecision[]; categories: CategoryDecision[]
  onAccounts: (a: AccountDecision[]) => void; onCategories: (c: CategoryDecision[]) => void; onBack: () => void; onNext: () => void
}) {
  const existingAccounts = useAccounts().data ?? []
  const existingCategories = useCategories().data ?? []
  const setAccount = (i: number, d: AccountDecision) => onAccounts(accounts.map((a, j) => (j === i ? d : a)))
  const setCategory = (i: number, d: CategoryDecision) => onCategories(categories.map((c, j) => (j === i ? d : c)))

  return (
    <>
      <CardContent className="grid gap-5">
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{preview.fileName}</span> · {ui.import.fileSummary(preview.rowCount, short(preview.from), short(preview.to))}
        </p>
        {preview.flagged.length > 0 && (
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>{ui.import.flaggedTitle(preview.flagged.length)}</AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc pl-4">
                {preview.flagged.slice(0, 8).map((f) => <li key={f.line}>{ui.import.flaggedRow(f.line, f.reason)}</li>)}
                {preview.flagged.length > 8 && <li>{ui.import.andMore(preview.flagged.length - 8)}</li>}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid items-start gap-5 md:grid-cols-2">
          <MappingTable title={ui.import.accounts} rows={preview.accounts.map((a, i) => {
            const d = accounts[i]
            return {
              name: a.name, rows: a.rows,
              value: d.action === 'Existing' ? d.accountId! : d.action === 'Create' ? CREATE : EXCLUDE,
              options: existingAccounts.map((x) => ({ id: x.id, label: `${x.name}${x.isArchived ? ui.masterData.archivedSuffix : ''}` })),
              onChange: (v: string) => setAccount(i, v === CREATE ? { name: a.name, action: 'Create', type: d.type ?? 'Bank' }
                : v === EXCLUDE ? { name: a.name, action: 'Exclude' } : { name: a.name, action: 'Existing', accountId: v }),
              extra: d.action === 'Create' && (
                <Select value={d.type} onValueChange={(t) => setAccount(i, { ...d, type: t as AccountType })}>
                  <SelectTrigger aria-label={ui.import.typeFor(a.name)} className="h-8 w-32"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper" className="max-h-72">
                    {Object.entries(ui.accounts.types).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              ),
            }
          })} />
          <MappingTable title={ui.import.categories} rows={preview.categories.map((c, i) => {
            const d = categories[i]
            return {
              name: c.name, kind: c.kind!, rows: c.rows,
              value: d.action === 'Existing' ? d.categoryId! : d.action === 'Create' ? CREATE : EXCLUDE,
              options: existingCategories.filter((x) => x.kind === c.kind).map((x) => ({ id: x.id, label: `${x.name}${x.isArchived ? ui.masterData.archivedSuffix : ''}` })),
              onChange: (v: string) => setCategory(i, v === CREATE ? { name: c.name, kind: c.kind!, action: 'Create' }
                : v === EXCLUDE ? { name: c.name, kind: c.kind!, action: 'Exclude' } : { name: c.name, kind: c.kind!, action: 'Existing', categoryId: v }),
            }
          })} />
        </div>
        <p className="text-xs text-muted-foreground">{ui.import.mapHint}</p>
      </CardContent>
      <CardFooter className="gap-2">
        <Button onClick={onNext}>{ui.import.review}</Button>
        <Button variant="outline" onClick={onBack}>{ui.import.otherFile}</Button>
      </CardFooter>
    </>
  )
}

type MappingRow = {
  name: string; kind?: CategoryKind; rows: number; value: string
  options: { id: string; label: string }[]; onChange: (v: string) => void; extra?: ReactNode
}

function MappingTable({ title, rows }: { title: string; rows: MappingRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-3">{ui.import.inTheFile(title)}</TableHead>
            <TableHead>{ui.import.use}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={`${r.kind ?? ''}${r.name}`}>
              <TableCell className="pl-3">
                <div className="font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">{ui.import.rowMeta(r.kind && ui.common.types[r.kind], r.rows)}</div>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={r.value} onValueChange={r.onChange}>
                    <SelectTrigger aria-label={ui.import.useFor(r.name)} className="h-8 w-44"><SelectValue /></SelectTrigger>
                    <SelectContent position="popper" className="max-h-72">
                      <SelectItem value={CREATE}>{ui.import.createNew}</SelectItem>
                      <SelectItem value={EXCLUDE}>{ui.import.exclude}</SelectItem>
                      {r.options.length > 0 && <SelectSeparator />}
                      {r.options.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {r.extra}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function ReviewStep({ preview, accounts, categories, onBack, onDone }: {
  preview: ImportPreview; accounts: AccountDecision[]; categories: CategoryDecision[]; onBack: () => void; onDone: (plan: ImportPlan) => void
}) {
  const [mode, setMode] = useState<ImportMode>('Merge')
  const [decisions, setDecisions] = useState<Record<string, string>>({})
  const [typed, setTyped] = useState('')
  const request = { previewId: preview.previewId, mode, accounts, categories, decisions }
  // The counts come from the same plan the import saves, so what you see is what is saved.
  const { data: plan, isFetching, error } = useImportPlan(request)
  const commit = useImportCommit()
  const setDecision = (key: string, value: string) => setDecisions((all) => ({ ...all, [key]: value }))

  const replace = mode !== 'Merge'
  const ready = !!plan && !isFetching && !error && (mode !== 'ReplaceAll' || typed === 'REPLACE')
  const run = () => commit.mutate(request, { onSuccess: onDone })

  return (
    <>
      <CardContent className="grid gap-5">
        <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label={ui.import.modeLabel}>
          {MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
              className={cn('flex flex-col gap-1 rounded-lg border p-3 text-left', mode === m && 'border-2 border-foreground')}>
              <span className="text-sm font-medium">{ui.import.modes[m]}{m === 'Merge' && <span className="font-normal text-muted-foreground">{ui.import.defaultMode}</span>}</span>
              <span className="text-xs text-muted-foreground">{ui.import.modeHints[m]}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={ui.import.statNew} value={plan?.new} />
          <Stat label={ui.import.statAlready} value={plan?.alreadyImported} />
          <Stat label={ui.import.statDuplicates} value={plan?.possibleDuplicates.length} />
          <Stat label={ui.import.statTrash} value={plan?.toReplace} tone={plan?.toReplace ? 'text-warning' : undefined} />
        </div>

        {plan && plan.possibleDuplicates.length > 0 && (
          <DecisionTable title={ui.import.duplicatesTitle} hint={ui.import.duplicatesHint}
            rows={plan.possibleDuplicates.map((d) => ({
              key: d.key, cells: [short(d.date), d.account, d.category ?? ui.common.types[d.type], d.note ?? ''], amount: formatMoney(d.amount),
              value: d.import ? 'Import' : 'Skip', options: ['Skip', 'Import'],
            }))}
            onChange={setDecision} />
        )}
        {plan && plan.changed.length > 0 && (
          <DecisionTable title={ui.import.changedTitle} hint={ui.import.changedHint}
            rows={plan.changed.map((c) => ({
              key: c.key, cells: [short(c.date), c.account, ui.common.types[c.type], ui.import.was(formatMoney(c.existingAmount))], amount: formatMoney(c.newAmount),
              value: c.decision, options: ['Keep', 'Replace', 'Both'],
            }))}
            onChange={setDecision} />
        )}

        {error && (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>{ui.import.fixMapping}</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        )}
        {plan && !error && (
          <Alert className={cn(replace && 'border-warning/50 bg-warning/10')}>
            {replace ? <AlertTriangleIcon /> : <CheckCircle2Icon />}
            <AlertTitle>{ui.import.whatHappens}</AlertTitle>
            <AlertDescription>
              {ui.import.summary({
                added: plan.new, accounts: plan.createdAccounts, categories: plan.createdCategories,
                trash: replace ? plan.toReplace : undefined,
                range: mode === 'ReplaceRange' ? ui.import.between(short(plan.from), short(plan.to)) : undefined,
                excluded: plan.excluded, flagged: plan.flagged,
              })}
            </AlertDescription>
          </Alert>
        )}
        {mode === 'ReplaceAll' && (
          <div className="grid max-w-sm gap-1.5">
            <Label htmlFor="type-replace">{ui.import.typeReplace}</Label>
            <Input id="type-replace" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </div>
        )}
      </CardContent>
      <CardFooter className="gap-2">
        <Button variant={replace ? 'destructive' : 'default'} disabled={!ready || commit.isPending} onClick={run}>
          {commit.isPending ? ui.import.importing : plan
            ? ui.import.importButton(plan.new, replace ? plan.toReplace : undefined)
            : ui.import.checking}
        </Button>
        <Button variant="outline" onClick={onBack} disabled={commit.isPending}>{ui.import.back}</Button>
      </CardFooter>
    </>
  )
}

function Stat({ label, value, tone }: { label: string; value: number | undefined; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border px-4 py-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn('text-xl font-semibold tabular-nums', tone)}>{value ?? '–'}</span>
    </div>
  )
}

type DecisionRow = { key: string; cells: string[]; amount: string; value: string; options: string[] }

function DecisionTable({ title, hint, rows, onChange }: { title: string; hint: string; rows: DecisionRow[]; onChange: (key: string, value: string) => void }) {
  return (
    <div className="grid gap-2">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="max-h-72 overflow-y-auto rounded-lg border">
        <Table className="tabular-nums">
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.key}>
                {r.cells.map((c, i) => <TableCell key={i} className={cn(i === 0 && 'pl-3', i === 3 && 'max-w-56 truncate text-muted-foreground')}>{c}</TableCell>)}
                <TableCell className="text-right font-medium">{r.amount}</TableCell>
                <TableCell className="w-36 pr-3">
                  <Select value={r.value} onValueChange={(v) => onChange(r.key, v)}>
                    <SelectTrigger aria-label={ui.import.decision} className="h-8 w-32"><SelectValue /></SelectTrigger>
                    <SelectContent position="popper" className="max-h-72">{r.options.map((o) => <SelectItem key={o} value={o}>{ui.import.decisions[o]}</SelectItem>)}</SelectContent>
                  </Select>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
