import { WalletIcon } from 'lucide-react'
import { ui } from '@/lib/i18n'

/** Logo tile + app name, shared by the login card and the sidebar header. */
export function BrandMark({ subtitle }: { subtitle?: string }) {
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <WalletIcon className="size-[18px]" aria-hidden />
      </span>
      <span className="flex flex-col leading-tight">
        <span className={subtitle ? 'text-sm font-semibold' : 'text-lg font-semibold tracking-tight'}>{ui.appName}</span>
        {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      </span>
    </>
  )
}
