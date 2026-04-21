import { useI18n } from './I18nProvider'

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n()
  return (
    <div className="lang-switcher" role="group" aria-label={t('common.languageGroupLabel')}>
      <button type="button" className={locale === 'en' ? '' : 'ghost'} onClick={() => setLocale('en')}>
        {t('common.languageEnglish')}
      </button>
      <button type="button" className={locale === 'my' ? '' : 'ghost'} onClick={() => setLocale('my')}>
        {t('common.languageMyanmar')}
      </button>
    </div>
  )
}
