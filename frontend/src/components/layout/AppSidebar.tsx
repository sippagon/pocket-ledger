import {
  ArrowDownToLineIcon,
  ChevronsUpDownIcon,
  LandmarkIcon,
  LayoutGridIcon,
  ListIcon,
  LogOutIcon,
  PieChartIcon,
  RepeatIcon,
  SlidersHorizontalIcon,
  TagIcon,
  TargetIcon,
  Trash2Icon,
  type LucideIcon,
} from 'lucide-react'
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui'
import { Link, useLocation } from 'react-router-dom'
import { BrandMark } from '@/components/BrandMark'
import { UserIdentity } from '@/components/UserIdentity'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useMe } from '@/lib/api/me'
import { signOut } from '@/lib/auth/msal'
import { useTheme, type ThemeChoice } from '@/lib/theme'
import { ui } from '@/lib/i18n'

type NavItem = { to: string; label: string; icon: LucideIcon }

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: ui.nav.ledger,
    items: [
      { to: '/', label: ui.nav.transactions, icon: ListIcon },
      { to: '/stats', label: ui.nav.stats, icon: PieChartIcon },
      { to: '/budgets', label: ui.nav.budgets, icon: TargetIcon },
      { to: '/accounts', label: ui.nav.accounts, icon: LandmarkIcon },
      { to: '/recurring', label: ui.nav.recurring, icon: RepeatIcon },
    ],
  },
  { label: ui.nav.masterData, items: [{ to: '/categories', label: ui.nav.categories, icon: TagIcon }] },
  {
    label: ui.nav.data,
    items: [
      { to: '/import', label: ui.nav.importExport, icon: ArrowDownToLineIcon },
      { to: '/trash', label: ui.nav.trash, icon: Trash2Icon },
      { to: '/settings', label: ui.nav.settings, icon: SlidersHorizontalIcon },
    ],
  },
]

const THEMES: ThemeChoice[] = ['light', 'dark', 'system']

/** §3.2: set when the app is opened from the portal, which then gets a link back. */
const PORTAL_URL = (import.meta.env.VITE_PORTAL_URL as string | undefined)?.trim()

/** Light / Dark / System as a segmented control; Radix radio items keep menu keyboard navigation. */
function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenuPrimitive.RadioGroup
      value={theme}
      onValueChange={(t) => setTheme(t as ThemeChoice)}
      aria-label={ui.theme.label}
      className="mx-1 mb-1 grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-[3px]"
    >
      {THEMES.map((t) => (
        <DropdownMenuPrimitive.RadioItem
          key={t}
          value={t}
          onSelect={(e) => e.preventDefault()} // keep the menu open while switching
          className="flex h-7 cursor-default items-center justify-center rounded-md text-xs text-muted-foreground outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-card data-[state=checked]:font-semibold data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
        >
          {ui.theme.choices[t]}
        </DropdownMenuPrimitive.RadioItem>
      ))}
    </DropdownMenuPrimitive.RadioGroup>
  )
}

function ProfileMenu() {
  const { data: me } = useMe()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" aria-label={ui.nav.profileMenu}>
          <UserIdentity name={me?.name} email={me?.email} square />
          <ChevronsUpDownIcon className="ml-auto text-muted-foreground" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel className="font-normal">
          <UserIdentity name={me?.name} email={me?.email} square />
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="pb-1 text-xs font-normal text-muted-foreground">{ui.theme.label}</DropdownMenuLabel>
        <ThemeSwitch />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <SlidersHorizontalIcon aria-hidden /> {ui.nav.settings}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void signOut()}>
          <LogOutIcon aria-hidden /> {ui.common.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppSidebar() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  // On a phone the sidebar is a drawer: picking a page closes it.
  const { setOpenMobile } = useSidebar()
  const close = () => setOpenMobile(false)
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link to="/" onClick={close}>
                <BrandMark subtitle={ui.nav.brandSubtitle(me?.settings.baseCurrency ?? 'THB')} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const active = pathname === item.to
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                      <Link to={item.to} aria-current={active ? 'page' : undefined} onClick={close}>
                        <item.icon aria-hidden />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {PORTAL_URL && (
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip={ui.nav.portal}>
                <a href={PORTAL_URL}><LayoutGridIcon aria-hidden /><span>{ui.nav.portal}</span></a>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <ProfileMenu />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
