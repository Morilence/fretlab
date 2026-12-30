import { useTranslation } from 'react-i18next'

export function NoteLabels({
  numbered,
  onChange,
}: {
  numbered: boolean
  onChange: (value: boolean) => void
}) {
  const { t } = useTranslation('board')
  return (
    <div className="seg">
      {['names', 'degrees'].map((key, i) => (
        <button
          key={key}
          aria-pressed={numbered === !!i}
          className={numbered === !!i ? 'on' : ''}
          onClick={() => onChange(!!i)}
        >
          {t(key)}
        </button>
      ))}
    </div>
  )
}
