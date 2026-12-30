import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useJamSession } from './jam/useJamSession'
import Mixer from './jam/Mixer'
import PracticeBoard from './jam/PracticeBoard'
import Solo from './jam/Solo'
import './practice.css'
import './jam.css'

export default function Jam({ lesson }: { lesson?: number }) {
  const { t } = useTranslation('jam')
  const session = useJamSession(lesson)
  const { plan, second, changeRound, lab } = session
  return (
    <div className="jam">
      <div className="page-heading">
        <h1>{t('title')}</h1>
        {lesson === undefined && (
          <a className="text-link" href="#/courses/20">
            {t('lessonLink')}
            <ArrowRight size={16} />
          </a>
        )}
        {plan?.rounds && (
          <div className="seg jam-rounds">
            {plan.rounds.map((label, i) => (
              <button
                key={i}
                aria-pressed={Number(second) === i}
                className={Number(second) === i ? 'on' : ''}
                onClick={() => changeRound(i)}
              >
                {i ? t('second') : t('first')} · {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="jam-deck" ref={lab}>
        <Mixer session={session} />
        <PracticeBoard session={session} />
      </div>
      <Solo session={session} />
    </div>
  )
}
