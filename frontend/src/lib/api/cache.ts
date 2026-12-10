import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { defaultShouldDehydrateQuery, type Query } from '@tanstack/react-query'
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client'

/**
 * §7.4: the last data the app showed is kept in localStorage, so the next visit draws the ledger at once while a cold
 * App Service and database wake up; every query still refetches in the background. The cache belongs to one
 * account and one build: signing out, an Access denied answer, another account or a new deploy drops it.
 */
const STORAGE_KEY = 'pocket-ledger-cache'
const MAX_AGE = 7 * 24 * 60 * 60 * 1000

export function persistOptions(accountId: string): Omit<PersistQueryClientOptions, 'queryClient'> {
  return {
    persister: createAsyncStoragePersister({ storage: window.localStorage, key: STORAGE_KEY }),
    maxAge: MAX_AGE,
    // In a build this module's URL carries the bundle's content hash, so a deploy never reads data saved in another shape.
    buster: `${new URL(import.meta.url).pathname}|${accountId}`,
    // Import previews and history are large and only matter on their own page.
    dehydrateOptions: { shouldDehydrateQuery: (q: Query) => defaultShouldDehydrateQuery(q) && !String(q.queryKey[0]).startsWith('import') },
  }
}

export function clearPersistedCache() {
  localStorage.removeItem(STORAGE_KEY)
}
