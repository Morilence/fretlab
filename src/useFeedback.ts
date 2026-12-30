import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type Values = Record<string, string | number>

// Keep feedback translatable when the language changes mid-exercise.
export function useFeedback(namespace: string) {
  const { t } = useTranslation(namespace)
  const [message, setMessage] = useState<{ key: string; values?: Values }>()
  function show(key = '', values?: Values) {
    setMessage(key ? { key, values } : undefined)
  }
  return [message ? t(message.key, message.values ?? {}) : '', show] as const
}
