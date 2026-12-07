import {
  ArrowDownToLineIcon,
  ChevronsUpDownIcon,
  LandmarkIcon,
  ListIcon,
  LogOutIcon,
  PieChartIcon,
  SlidersHorizontalIcon,
  TagIcon,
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
} from '@/components/ui/sidebar'
import { useMe } from '@/lib/api/me'
import { signOut } from '@/lib/auth/msal'
import { useTheme, type ThemeChoice } from '@/lib/theme'

type NavItem = { to: string; label: string; icon: LucideIcon }

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Ledger',
    items: [
      { to: '/', label: 'Transactions', icon: ListIcon },
      { to: '/stats', label: 'Stats', icon: PieChartIcon },
      { to: '/accounts', label: 'Accounts', icon: LandmarkIcon },
    ],
  },
  { label: 'Master data', items: [{ to: '/categories', label: 'Categories', icon: TagIcon }] },
  {
    label: 'Data',
    items: [
      { to: '/import', label: 'Import / Export', icon: ArrowDownToLineIcon },
      { to: '/settings', label: 'Settings', icon: SlidersHorizontalIcon },
    ],
  },
]

const THEMES: ThemeChoice[] = ['light', 'dark', 'system']

/** Light / Dark / System as a segmented control; Radix radio items keep menu keyboard navigation. */
function ThemeSwitch() {
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenuPrimitive.RadioGroup
      value={theme}
      onValueChange={(t) => setTheme(t as ThemeChoice)}
      aria-label="Theme"
      className="mx-1 mb-1 grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-[3px]"
    >
      {THEMES.map((t) => (
        <DropdownMenuPrimitive.RadioItem
          key={t}
          value={t}
          onSelect={(e) => e.preventDefault()} // keep the menu open while switching
          className="flex h-7 cursor-default items-center justify-center rounded-md text-xs capitalize text-muted-foreground outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-card data-[state=checked]:font-semibold data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
        >
          {t}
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
        <SidebarMenuButton size="lg" aria-label="Profile and settings">
          <UserIdentity name={me?.name} email={me?.email} square />
          <ChevronsUpDownIcon className="ml-auto text-muted-foreground" aria-hidden />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel className="font-normal">
          <UserIdentity name={me?.name} email={me?.email} square />
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="pb-1 text-xs font-normal text-muted-foreground">Theme</DropdownMenuLabel>
        <ThemeSwitch />
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <SlidersHorizontalIcon aria-hidden /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => void signOut()}>
          <LogOutIcon aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppSidebar() {
  const { data: me } = useMe()
  const { pathname } = useLocation()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link to="/">
                <BrandMark subtitle={`Personal · ${me?.settings.baseCurrency ?? 'THB'}`} />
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
                      <Link to={item.to} aria-current={active ? 'page' : undefined}>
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
          <SidebarMenuItem>
            <ProfileMenu />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
