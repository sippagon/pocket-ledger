export { cn } from "cn"

/** plural(1, 'day') → "1 day", plural(3, 'day') → "3 days"; irregular ones pass the plural: plural(2, 'category', 'categories'). */
export function plural(n: number, noun: string, pluralNoun = `${noun}s`): string {
  return `${n} ${n === 1 ? noun : pluralNoun}`
}

/** "Sippagon Nimsaun" → "SN"; used in avatar fallbacks. */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?'
}
