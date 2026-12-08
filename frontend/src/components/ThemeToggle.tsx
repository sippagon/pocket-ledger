import { MoonIcon, SunIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/lib/theme'
import { ui } from '@/lib/i18n'

/** Light ↔ dark icon button for pages outside the app shell (login). */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme()
  const next = resolvedTheme === 'dark' ? 'light' : 'dark'
  return (
    <Button variant="outline" size="icon" className={className} aria-label={ui.theme.switchTo(next)} onClick={() => setTheme(next)}>
      {resolvedTheme === 'dark' ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
    </Button>
  )
}
