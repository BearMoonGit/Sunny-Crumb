import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import en from '../locales/en.json'
import my from '../locales/my.json'

export type Locale = 'en' | 'my'

const STORAGE_KEY = 'bf_locale'

const bundles: Record<Locale, Record<string, unknown>> = {
  en: en as Record<string, unknown>,
  my: my as Record<string, unknown>,
}

function lookup(obj: Record<string, unknown>, path: string): string | undefined {
  const parts = path.split('.')
  let cur: unknown = obj
  for (const p of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[p]
  }
  return typeof cur === 'string' ? cur : undefined
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => String(params[key] ?? ''))
}

export function createTranslator(locale: Locale) {
  const primary = bundles[locale]
  const fallback = bundles.en
  return (path: string, params?: Record<string, string | number>) => {
    const raw = lookup(primary, path) ?? lookup(fallback, path) ?? path
    return interpolate(raw, params)
  }
}

type I18nContextValue = {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: ReturnType<typeof createTranslator>
}

const I18nContext = createContext<I18nContextValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY)
      return s === 'my' ? 'my' : 'en'
    } catch {
      return 'en'
    }
  })

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* ignore */
    }
  }, [])

  const t = useMemo(() => createTranslator(locale), [locale])

  useEffect(() => {
    document.documentElement.lang = locale === 'my' ? 'my' : 'en'
  }, [locale])

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within I18nProvider')
  return ctx
}
