import {
  AwardIcon, BabyIcon, BadgePercentIcon, BanknoteIcon, BeerIcon, BikeIcon, BookOpenIcon, BriefcaseIcon, Building2Icon,
  BusIcon, CakeIcon, CameraIcon, CarIcon, CircleEllipsisIcon, CirclePlusIcon, ClapperboardIcon, CoffeeIcon, CoinsIcon,
  CreditCardIcon, DogIcon, DropletIcon, DumbbellIcon, FlameIcon, FuelIcon, Gamepad2Icon, GiftIcon, GraduationCapIcon,
  HandHeartIcon, HeartPulseIcon, HouseIcon, LandmarkIcon, LaptopIcon, MusicIcon, PackageIcon, PaletteIcon, PiggyBankIcon,
  PillIcon, PlaneIcon, ReceiptIcon, RepeatIcon, RotateCcwIcon, ScaleIcon, ScissorsIcon, ShieldCheckIcon, ShirtIcon,
  ShoppingBagIcon, ShoppingBasketIcon, ShoppingCartIcon, SmartphoneIcon, SparklesIcon, StethoscopeIcon, TicketIcon,
  TrainFrontIcon, TreePalmIcon, TrendingUpIcon, TruckIcon, TvIcon, UmbrellaIcon, UsersIcon, UtensilsIcon, WalletIcon,
  WifiIcon, WrenchIcon, ZapIcon, type LucideIcon,
} from 'lucide-react'

/** Appendix A category palette: stored as the light hex, shown as the dark hex in dark mode. Keep in sync with CategoryCatalog.cs. */
export const PALETTE = [
  { name: 'orange', light: '#ea580c', dark: '#fb923c' },
  { name: 'amber', light: '#a16207', dark: '#facc15' },
  { name: 'lime', light: '#4d7c0f', dark: '#a3e635' },
  { name: 'teal', light: '#0f766e', dark: '#2dd4bf' },
  { name: 'sky', light: '#0284c7', dark: '#38bdf8' },
  { name: 'blue', light: '#2563eb', dark: '#60a5fa' },
  { name: 'indigo', light: '#4f46e5', dark: '#a5b4fc' },
  { name: 'purple', light: '#9333ea', dark: '#c084fc' },
  { name: 'pink', light: '#db2777', dark: '#f472b6' },
  { name: 'red', light: '#dc2626', dark: '#f87171' },
  { name: 'stone', light: '#57534e', dark: '#d6d3d1' },
  { name: 'zinc', light: '#71717a', dark: '#a1a1aa' },
] as const

/** Curated lucide icons, keyed by the name stored in the database. Keep in sync with CategoryCatalog.cs. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  utensils: UtensilsIcon, coffee: CoffeeIcon, cake: CakeIcon, beer: BeerIcon,
  'shopping-basket': ShoppingBasketIcon, 'shopping-cart': ShoppingCartIcon, 'shopping-bag': ShoppingBagIcon, shirt: ShirtIcon,
  'train-front': TrainFrontIcon, bus: BusIcon, car: CarIcon, bike: BikeIcon, fuel: FuelIcon, plane: PlaneIcon,
  'tree-palm': TreePalmIcon, ticket: TicketIcon,
  receipt: ReceiptIcon, home: HouseIcon, 'building-2': Building2Icon, zap: ZapIcon, droplet: DropletIcon, flame: FlameIcon,
  wrench: WrenchIcon, smartphone: SmartphoneIcon, wifi: WifiIcon, tv: TvIcon,
  repeat: RepeatIcon, 'heart-pulse': HeartPulseIcon, pill: PillIcon, stethoscope: StethoscopeIcon, dumbbell: DumbbellIcon,
  sparkles: SparklesIcon, scissors: ScissorsIcon,
  clapperboard: ClapperboardIcon, 'gamepad-2': Gamepad2Icon, music: MusicIcon, camera: CameraIcon, palette: PaletteIcon,
  users: UsersIcon, 'graduation-cap': GraduationCapIcon, 'book-open': BookOpenIcon,
  baby: BabyIcon, dog: DogIcon, 'hand-heart': HandHeartIcon, gift: GiftIcon, 'shield-check': ShieldCheckIcon,
  umbrella: UmbrellaIcon, package: PackageIcon, truck: TruckIcon,
  briefcase: BriefcaseIcon, award: AwardIcon, laptop: LaptopIcon, 'piggy-bank': PiggyBankIcon, 'trending-up': TrendingUpIcon,
  coins: CoinsIcon, banknote: BanknoteIcon, landmark: LandmarkIcon,
  wallet: WalletIcon, 'credit-card': CreditCardIcon, 'rotate-ccw': RotateCcwIcon, 'circle-plus': CirclePlusIcon,
  'circle-ellipsis': CircleEllipsisIcon, 'badge-percent': BadgePercentIcon, scale: ScaleIcon,
}

/** The color to paint with in the current theme. */
export function themedColor(lightHex: string, dark: boolean): string {
  if (!dark) return lightHex
  return PALETTE.find((p) => p.light === lightHex.toLowerCase())?.dark ?? lightHex
}
