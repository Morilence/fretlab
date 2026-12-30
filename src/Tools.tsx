import { AudioLines, Grid3X3, Timer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Chords from './tools/Chords'
import Metronome from './tools/Metronome'
import Tuner from './tools/Tuner'
import './tools.css'

const tools = [
  { key: 'metro', label: 'metro', Icon: Timer, page: Metronome },
  { key: 'tune', label: 'tune', Icon: AudioLines, page: Tuner },
  { key: 'chords', label: 'chords', Icon: Grid3X3, page: Chords },
]

type Defaults = { lesson?: number; root?: number; type?: number }

export default function Tools({ tab, ...defaults }: { tab: string } & Defaults) {
  const { t } = useTranslation('tools')
  const current = tools.find((tool) => tool.key === tab) ?? tools[0]
  return (
    <section className="tl-tools">
      <div className="page-heading">
        <h1>{t('title')}</h1>
        <div className="view-tabs tl-tabs" role="navigation" aria-label={t('title')}>
          {tools.map(({ key, label, Icon }) => (
            <a
              key={key}
              href={'#/tools/' + key + (defaults.lesson === undefined ? '' : '?lesson=' + defaults.lesson)}
              aria-current={current.key === key ? 'page' : undefined}
            >
              <Icon size={17} />
              {t(label)}
            </a>
          ))}
        </div>
      </div>
      <div className="tl-layout">
        <current.page {...defaults} />
      </div>
    </section>
  )
}
