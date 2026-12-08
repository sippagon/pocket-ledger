import { useSearchParams } from 'react-router-dom'
import { useMe } from '@/lib/api/me'
import { ledgerNow, monthKey, parseMonthKey, periodContaining, shiftPeriod, type Period } from '@/lib/period'

/**
 * The selected ledger month, kept in `?month=` so Transactions and Stats agree and links (Stats → drill-down,
 * back button) keep it. Defaults to the period containing today under the user's MonthStartDay.
 */
export function usePeriod() {
  const startDay = useMe().data?.settings.monthStartDay ?? 1
  const [params, setParams] = useSearchParams()
  const period = parseMonthKey(params.get('month'), startDay) ?? periodContaining(ledgerNow().date, startDay)

  const setParam = (key: string, value: string | null) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const goTo = (p: Period) => setParam('month', monthKey(p))

  return { period, startDay, params, setParam, goTo, shift: (months: number) => goTo(shiftPeriod(period, months, startDay)) }
}
