import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn, initials } from '@/lib/utils'

/** Avatar + name over email, shared by the profile menu and the Access denied card. */
export function UserIdentity({ name, email, square = false }: { name?: string | null; email?: string | null; square?: boolean }) {
  const shape = square ? 'rounded-lg after:rounded-lg' : undefined
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
      <Avatar className={shape}>
        <AvatarFallback className={cn('text-xs font-semibold', shape)}>{initials(name)}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-[13px] font-semibold">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{email}</span>
      </span>
    </span>
  )
}
