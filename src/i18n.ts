import { createInstance, type Resource } from 'i18next'
import { initReactI18next } from 'react-i18next'

export const languages = [
  { code: 'zh-CN', name: '简体中文', short: '简体' },
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'zh-TW', name: '繁體中文', short: '繁體' },
] as const

const resources: Resource = {}
const catalogs = import.meta.glob('./locales/*/*.json', { eager: true, import: 'default' })
for (const [path, catalog] of Object.entries(catalogs)) {
  const [, , language, file] = path.split('/')
  const locale = (resources[language] ??= {})
  locale[file.replace('.json', '')] = catalog as Record<string, string>
}

const preference = 'fretlab.language'
function initialLanguage() {
  try {
    const saved = localStorage.getItem(preference)
    if (saved && languages.some(({ code }) => code === saved)) return saved
  } catch {
    /* Storage may be disabled. */
  }
  for (const lang of navigator.languages) {
    if (/^zh-(Hant|TW|HK|MO)/i.test(lang)) return 'zh-TW'
    if (/^zh\b/i.test(lang)) return 'zh-CN'
    if (/^en\b/i.test(lang)) return 'en'
  }
  return 'zh-CN'
}

export const i18n = createInstance()
void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage(),
  supportedLngs: languages.map((l) => l.code),
  fallbackLng: 'zh-CN',
  defaultNS: 'common',
  keySeparator: false,
  load: 'currentOnly',
  initAsync: false,
  interpolation: { escapeValue: false },
})

function updateDocument() {
  document.documentElement.lang = i18n.language
  document.title = i18n.t('pageTitle')
  document.querySelector('meta[name="description"]')?.setAttribute('content', i18n.t('description'))
}
updateDocument()
i18n.on('languageChanged', updateDocument)

export function setLanguage(language: string) {
  void i18n.changeLanguage(language)
  try {
    localStorage.setItem(preference, language)
  } catch {
    /* Keep the selection in this tab. */
  }
}
