import { en } from '@/locales/en'

/**
 * All UI text (§4 i18n): components read `ui.<screen>.<text>`, never a literal. To add Thai, write `locales/th.ts`
 * as `export const th: Strings = { … }` (the type lists every key) and pick it here from the user's locale setting.
 * Dates and amounts use `ui.locale` with Intl. API error messages come from the server and stay English.
 */
export type Strings = typeof en
export const ui: Strings = en
