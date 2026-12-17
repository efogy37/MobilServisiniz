import { de } from './de'
import { tr, type Dictionary } from './tr'

export type Locale = 'tr' | 'de'
export type { Dictionary }

function resolveLocale(): Locale {
  // Metro/Expo, `process.env.EXPO_PUBLIC_* || 'tr'` ifadelerini bazen bozuyor
  // ('de'==='tr'.trim()... gibi). Karsilastirmayi sade tut + web host fallback.
  const env = process.env.EXPO_PUBLIC_LOCALE
  if (typeof env === 'string' && env.trim().toLowerCase() === 'de') return 'de'
  if (typeof window !== 'undefined') {
    const host = (window.location?.hostname || '').toLowerCase()
    if (host.startsWith('app-de.') || host.includes('.de.') || host.endsWith('.de')) return 'de'
  }
  return 'tr'
}

export const locale: Locale = resolveLocale()
export const isGerman = locale === 'de'
export const htmlLang = locale === 'de' ? 'de' : 'tr'
export const numberLocale = locale === 'de' ? 'de-DE' : 'tr-TR'

const catalogs: Record<Locale, Dictionary> = {
  tr: tr as Dictionary,
  de: de as Dictionary,
}
const active = catalogs[locale]

function lookup(dict: Dictionary, key: string): string | undefined {
  const parts = key.split('.')
  let cur: string | Dictionary | undefined = dict
  for (const p of parts) {
    if (cur == null || typeof cur === 'string') return undefined
    cur = cur[p]
  }
  return typeof cur === 'string' ? cur : undefined
}

/** `t('nav.home')` — eksik key’de TR fallback. */
export function t(key: string, params?: Record<string, string | number>): string {
  let value = lookup(active, key) ?? lookup(tr as Dictionary, key)
  if (value == null) {
    if (__DEV__) console.warn(`[i18n] missing key: ${key}`)
    return key
  }
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      value = value.replaceAll(`{${k}}`, String(v))
    }
  }
  return value
}

export function statusLabel(status: string): string {
  return t(`status.${status}`)
}

export function statusShortLabel(status: string): string {
  const short = lookup(active, `statusShort.${status}`) ?? lookup(tr, `statusShort.${status}`)
  return short ?? statusLabel(status)
}

export function payMethodLabel(method: string): string {
  return t(`pay.${method}`)
}

export function monthName(monthIndex: number): string {
  return t(`months.${monthIndex}`)
}

/** Bilinen renk adını locale’e çevir; bilinmiyorsa orijinali bırak. */
export function colorLabel(raw: string | null | undefined): string {
  const s = (raw ?? '').trim()
  if (!s) return '—'
  const key = s
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, '')
  const mapped = lookup(active, `color.${key}`) ?? lookup(tr as Dictionary, `color.${key}`)
  return mapped ?? s
}

export function fuelOptionLabel(code: string): string {
  return t(`fuel.${code}`)
}

export function complaintCategoryLabel(cat: string): string {
  return t(`complaintCat.${cat}`)
}

export function roleLabel(role: string): string {
  const key = role?.trim().toLowerCase()
  const mapped = lookup(active, `roles.${key}`) ?? lookup(tr as Dictionary, `roles.${key}`)
  return typeof mapped === 'string' ? mapped : role
}
