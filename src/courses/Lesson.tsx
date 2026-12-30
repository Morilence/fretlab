import { ArrowLeft, ArrowRight, Check, ChevronDown, Clock3 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { chapters, lessons } from '../lessons'
import { pad, useSaved } from '../music'
import { Demo } from './Demo'

const practiceLinks = [
  { lessons: [0, 1, 2, 3, 7, 12, 13], label: 'openBoard', route: 'home' },
  { lessons: [4, 5, 22], label: 'openMetro', route: 'tools/metro' },
  { lessons: [6], label: 'openEar', route: 'ear' },
  { lessons: [8, 9, 10, 11], label: 'openChords', route: 'tools/chords' },
  { lessons: [14, 15, 20, 21, 23], label: 'openJam', route: 'jam' },
  { lessons: [16, 17, 18, 19], label: 'openTab', route: 'tab' },
]

export function Lesson({ index, done, complete }: { index: number; done: boolean; complete: () => void }) {
  const { t } = useTranslation('courses')
  const l = lessons[index]
  const ci = Math.floor(index / 4)
  const [picked, setPicked] = useState(-1)
  const [step, setStep] = useState(
    location.hash.endsWith('?quiz=1') ? 2 : location.hash.endsWith('?practice=1') ? 1 : 0
  )
  const [checks, update] = useSaved<number[]>('lesson.' + index + '.checks', [])
  const { label, route } = practiceLinks.find((item) => item.lessons.includes(index))!
  const practice = l.practice
  const practiced = checks.length === practice.length
  return (
    <div className="lesson">
      <div className="row spaced crumb">
        <a className="text-link" href="#/courses">
          <ArrowLeft size={16} />
          {t('path')}
        </a>
        <span>{t('chapter', { number: pad(ci + 1), title: chapters[ci].title })}</span>
      </div>
      <div className="lesson-body">
        <article>
          <div className="lesson-intro">
            <div className="row">
              <b>{t('lesson', { number: pad(index + 1), total: lessons.length })}</b>
              <Clock3 size={15} /> {t('minutes', { minutes: l.minutes })}
            </div>
            <h1>{l.title}</h1>
            <p>{l.intro}</p>
          </div>
          <div className="lesson-steps">
            <button aria-pressed={step === 0} onClick={() => setStep(0)}>
              {t('read')}
            </button>
            <button aria-pressed={step === 1} onClick={() => setStep(1)}>
              {t('practice')}
              {practiced ? (
                <Check size={15} />
              ) : (
                <small>
                  {checks.length}/{practice.length}
                </small>
              )}
            </button>
            <button aria-pressed={step === 2} onClick={() => setStep(2)}>
              {t('quiz')}
              {done && <Check size={15} />}
            </button>
          </div>
          {step === 0 && (
            <div className="lesson-reading">
              {l.blocks.map((b, i) => (
                <details key={i} className="explain" open={i === 0}>
                  <summary className="row spaced">
                    <h2>{b.title}</h2>
                    <ChevronDown size={18} />
                  </summary>
                  <p>{b.text}</p>
                </details>
              ))}
            </div>
          )}
          {step === 1 && (
            <div className="checklist">
              <div className="row spaced">
                <p>{practiced ? t('allChecked') : t('checkOff')}</p>
                <a className="text-link lesson-practice" href={'#/' + route + '?lesson=' + index}>
                  {t(label)} <ArrowRight size={15} />
                </a>
              </div>
              {practice.map((p, i) => (
                <button
                  key={i}
                  aria-pressed={checks.includes(i)}
                  className={checks.includes(i) ? 'checked' : ''}
                  onClick={() => update(checks.includes(i) ? checks.filter((c) => c !== i) : [...checks, i])}
                >
                  <span>{checks.includes(i) && <Check size={15} />}</span>
                  {p}
                </button>
              ))}
            </div>
          )}
          {step === 2 && <Quiz index={index} picked={picked} choose={setPicked} complete={complete} />}
          <div className="row spaced lesson-nav">
            {index > 0 && (
              <a className="text-link" href={'#/courses/' + (index - 1)}>
                <ArrowLeft size={15} /> {t('previous')}
              </a>
            )}
            <a
              className={step === 2 && done ? 'primary' : 'text-link'}
              href={index === lessons.length - 1 ? '#/courses' : '#/courses/' + (index + 1)}
            >
              {index === lessons.length - 1 ? t('back') : t('next')}
              <ArrowRight size={15} />
            </a>
          </div>
        </article>
        <aside className="panel">
          <Demo index={index} />
        </aside>
      </div>
    </div>
  )
}

function Quiz({
  index,
  picked,
  choose,
  complete,
}: {
  index: number
  picked: number
  choose: (option: number) => void
  complete: () => void
}) {
  const { t } = useTranslation('courses')
  const quiz = lessons[index].quiz
  const correct = picked === quiz.answer
  return (
    <div className="quiz">
      <p>{quiz.q}</p>
      {quiz.options.map((option, i) => (
        <button
          className={'answer' + (picked === i ? (correct ? ' yes' : ' no') : '')}
          key={i}
          onClick={() => {
            choose(i)
            if (i === quiz.answer) complete()
          }}
        >
          <b>{'ABC'[i]}</b>
          {option}
        </button>
      ))}
      {picked >= 0 && (
        <p role="status" className={'feedback' + (correct ? '' : ' wrong')}>
          <b>{correct ? t('correct') : t('retry')}</b>
          {correct ? quiz.why : quiz.hint}
        </p>
      )}
    </div>
  )
}
