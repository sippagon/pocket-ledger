const DAY_MS = 86_400_000

/** Whole days until the row is deleted for good, counting a part day as one; 0 once it is due. */
export function daysLeft(deletedAtUtc: string, trashDays: number, now: Date): number {
  const due = new Date(deletedAtUtc).getTime() + trashDays * DAY_MS
  return Math.max(0, Math.ceil((due - now.getTime()) / DAY_MS))
}
