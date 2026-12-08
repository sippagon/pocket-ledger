import { ui } from '@/lib/i18n'

/** Shared by the Stats charts. The donut, the bars and the trend each show this many categories, the rest as "Other". */
export const TOP_CATEGORIES = 7

const compact = new Intl.NumberFormat(ui.locale, { notation: 'compact', maximumFractionDigits: 1 })

/** Money axis tick: "฿12.5K". */
export const moneyTick = (v: number) => `฿${compact.format(v)}`

export const monthName = (month: number, style: 'short' | 'long' = 'short') =>
  new Date(2000, month - 1, 1).toLocaleDateString(ui.locale, { month: style })
