import { ui } from '@/lib/i18n'
/** Dates are ISO strings ("2026-12-07"), compared as text. Mirrors Period.cs (§9.4 month period rule). */
export type Period = { year: number; month: number; from: string; to: string }

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Local-time Date ↔ ISO date, for date pickers and display. */
export const toIsoDate = (date: Date) => iso(date.getFullYear(), date.getMonth() + 1, date.getDate())
export function fromIsoDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const startOf = (y: number, m: number, startDay: number) => Math.min(startDay, daysIn(y, m))

/** The period named for year/month: startDay of that month to the day before startDay of the next (clamped to month length). */
export function periodOf(year: number, month: number, startDay: number): Period {
  const next = new Date(Date.UTC(year, month, startOf(month === 12 ? year + 1 : year, month % 12 + 1, startDay) - 1))
  return { year, month, from: iso(year, month, startOf(year, month, startDay)), to: next.toISOString().slice(0, 10) }
}

export function periodContaining(date: string, startDay: number): Period {
  const [y, m, d] = date.split('-').map(Number)
  if (d >= startOf(y, m, startDay)) return periodOf(y, m, startDay)
  return m === 1 ? periodOf(y - 1, 12, startDay) : periodOf(y, m - 1, startDay)
}

export function shiftPeriod(p: Period, months: number, startDay: number): Period {
  const index = p.year * 12 + (p.month - 1) + months
  return periodOf(Math.floor(index / 12), (index % 12) + 1, startDay)
}

/** "2026-12": the URL form of a period (?month=). */
export const monthKey = (p: Period) => `${p.year}-${String(p.month).padStart(2, '0')}`

export function parseMonthKey(key: string | null, startDay: number): Period | null {
  const match = key?.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
  return match ? periodOf(Number(match[1]), Number(match[2]), startDay) : null
}

const shortDateFormat = new Intl.DateTimeFormat(ui.locale, { day: 'numeric', month: 'short', year: 'numeric' })
const shortDateTimeFormat = new Intl.DateTimeFormat(ui.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** "7 Dec 2026". */
export const shortDate = (date: string) => shortDateFormat.format(fromIsoDate(date))

/** A UTC timestamp in local time: "7 Dec, 14:05". */
export const shortDateTime = (utc: string) => shortDateTimeFormat.format(new Date(utc))

export function periodLabel(p: Period): string {
  return new Date(Date.UTC(p.year, p.month - 1, 1)).toLocaleDateString(ui.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

const bangkok = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

/** Ledger "now" in Asia/Bangkok (§4), whatever the browser's timezone: date "2026-12-07", time "12:34". */
export function ledgerNow(): { date: string; time: string } {
  const p = Object.fromEntries(bangkok.formatToParts(new Date()).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}
