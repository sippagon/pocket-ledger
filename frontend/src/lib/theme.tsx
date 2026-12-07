import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'
type Resolved = 'light' | 'dark'

const STORAGE_KEY = 'pocket-ledger-theme'
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)')

function readChoice(): ThemeChoice {
  const stored = localStorage.getItem(STORAGE_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

function resolve(choice: ThemeChoice, systemDark: boolean): Resolved {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice
}

function apply(resolved: Resolved) {
  document.documentElement.classList.toggle('dark', resolved === 'dark')
  document.documentElement.style.colorScheme = resolved
}

function subscribeSystem(onChange: () => void) {
  darkQuery.addEventListener('change', onChange)
  return () => darkQuery.removeEventListener('change', onChange)
}

// Apply before the first render so the page never flashes the wrong theme.
apply(resolve(readChoice(), darkQuery.matches))

type ThemeContextValue = { theme: ThemeChoice; resolvedTheme: Resolved; setTheme: (t: ThemeChoice) => void }

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(readChoice)
  const systemDark = useSyncExternalStore(subscribeSystem, () => darkQuery.matches)
  const resolvedTheme = resolve(theme, systemDark)

  useEffect(() => apply(resolvedTheme), [resolvedTheme])

  const setTheme = (t: ThemeChoice) => {
    localStorage.setItem(STORAGE_KEY, t)
    setThemeState(t)
  }

  return <ThemeContext value={{ theme, resolvedTheme, setTheme }}>{children}</ThemeContext>
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside ThemeProvider')
  return value
}
