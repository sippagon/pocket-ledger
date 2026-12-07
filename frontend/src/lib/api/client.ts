import { toast } from 'sonner'
import { acquireApiToken } from '@/lib/auth/msal'

const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** Fire-and-forget anonymous ping so a cold App Service starts while sign-in runs (§7.4). */
export function warmUpApi() {
  void fetch(`${baseUrl}/api/health`, { keepalive: true }).catch(() => undefined)
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  headers.set('Authorization', `Bearer ${await acquireApiToken()}`)
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const response = await fetchWithWakeUpNotice(`${baseUrl}${path}`, { ...init, headers })
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { title?: string; detail?: string } | null
    throw new ApiError(response.status, problem?.detail ?? problem?.title ?? `Request failed (${response.status})`)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

let slowRequests = 0

/** §7.4: a cold database can take 30–60 s to resume; say so after 3 s instead of looking stuck. */
async function fetchWithWakeUpNotice(url: string, init: RequestInit): Promise<Response> {
  let slow = false
  const timer = setTimeout(() => {
    slow = true
    if (slowRequests++ === 0) toast.loading('Waking up the database… your changes will save shortly.', { id: 'waking-up' })
  }, 3000)
  try {
    return await fetch(url, init)
  } finally {
    clearTimeout(timer)
    if (slow && --slowRequests === 0) toast.dismiss('waking-up')
  }
}
