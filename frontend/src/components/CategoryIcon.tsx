import { CircleEllipsisIcon } from 'lucide-react'
import { CATEGORY_ICONS, themedColor } from '@/lib/categories'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'

/** Icon on a tinted chip: category color at 10% (light) / 20% (dark) behind it (Appendix A). */
export function CategoryIcon({ icon, color, className }: { icon: string; color: string; className?: string }) {
  const dark = useTheme().resolvedTheme === 'dark'
  const fg = themedColor(color, dark)
  const Icon = CATEGORY_ICONS[icon] ?? CircleEllipsisIcon
  return (
    <span
      className={cn('flex size-[30px] shrink-0 items-center justify-center rounded-lg', className)}
      style={{ color: fg, backgroundColor: `${fg}${dark ? '33' : '1a'}` }}
    >
      <Icon className="size-4" aria-hidden />
    </span>
  )
}
