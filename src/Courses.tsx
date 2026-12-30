import { ArrowRight, BadgeCheck, Check, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLessonPlayback } from './courses/playback'
import { chapters, lessons } from './lessons'
import { pad, read, strings } from './music'
import { PlayIcon } from './ui'
import './courses.css'

export { lessons } from './lessons'
export { Lesson } from './courses/Lesson'

export function nextLesson(last: number, completed: number[]) {
  for (let i = 0; i < lessons.length; i++) {
    const index = (Math.max(0, last) + i) % lessons.length
    if (!completed.includes(index)) return index
  }
  return 0
}

export default function Courses({ completed, last }: { completed: number[]; last: number }) {
  const allDone = completed.length === lessons.length
  const current = nextLesson(last, completed)
  const [selected, select] = useState(Math.floor((last >= 0 ? last : current) / 4))
  const [practiced] = useState(() =>
    lessons.map(
      (lesson, i) => read<number[]>('lesson.' + i + '.checks', []).length === lesson.practice.length
    )
  )
  const [preview, setPreview] = useState(-1)
  const playback = useLessonPlayback()
  const { t } = useTranslation('courses')
  const chapter = chapters[selected]

  return (
    <div className="course-map">
      <div className="page-heading">
        <div className="row course-summary">
          <h1>{t('path')}</h1>
          <span>{t('completedQuizzes', { done: completed.length, total: lessons.length })}</span>
          <span>
            {t('completedPractice', { done: practiced.filter(Boolean).length, total: lessons.length })}
          </span>
        </div>
        <a className="primary" href={'#/courses/' + current}>
          {allDone
            ? t('review')
            : completed.length || last >= 0
              ? t('resume', { number: current + 1 })
              : t('start')}
          <ArrowRight size={17} />
        </a>
      </div>
      <div className="chapter-list">
        {chapters.map((c, i) => (
          <button
            key={i}
            aria-pressed={i === selected}
            onClick={() => {
              if (selected !== i) playback.stop()
              select(i)
            }}
          >
            <span>{pad(i + 1)}</span>
            {c.title}
            <small>
              {c.lessons.map((_, k) => (
                <i key={k} className={completed.includes(i * 4 + k) ? 'passed' : ''} />
              ))}
            </small>
          </button>
        ))}
      </div>
      <section className="unit" key={selected} aria-label={chapter.title}>
        <p className="unit-intro">{chapter.intro}</p>
        {chapter.lessons.map((l, k) => {
          const id = selected * 4 + k
          const playing = playback.playing && preview === id
          const { steps } = l.demo
          const passed = completed.includes(id)
          return (
            <div key={id} className="lesson-track" data-current={id === current && !allDone}>
              <a className="lesson-link" href={'#/courses/' + id}>
                <b>{pad(id + 1)}</b>
                <div>
                  <h2>{l.title}</h2>
                  <p>{l.intro}</p>
                </div>
                <span className="track-status">
                  {passed && (
                    <span>
                      <BadgeCheck size={15} /> {t('passed')}
                    </span>
                  )}
                  {practiced[id] && (
                    <span>
                      <Check size={15} /> {t('practiced')}
                    </span>
                  )}
                </span>
                <small>{t('minutes', { minutes: l.minutes })}</small>
                <ChevronRight size={17} />
              </a>
              <button
                className="track-listen"
                aria-label={t(playing ? 'stopPreview' : 'preview', { title: l.title })}
                aria-pressed={playing}
                onClick={() => {
                  if (playing) return playback.stop()
                  setPreview(id)
                  playback.play(id)
                }}
              >
                <span>
                  <PlayIcon active={playing} size={14} />
                </span>
                <svg viewBox="0 0 184 56" aria-hidden>
                  {strings.map((midi, s) => (
                    <path d={'M0 ' + (8 + 8 * s) + 'h184'} key={midi} />
                  ))}
                  {steps.map((group, i) => (
                    <g
                      key={i}
                      transform={'translate(' + ((i + 0.5) * 184) / steps.length + ',0)'}
                      className={playing && i === playback.pos ? 'sounding' : ''}
                    >
                      {playing && i === playback.pos && <rect x="-7" y="1" width="14" height="54" rx="7" />}
                      {group.map(([s]) => (
                        <circle key={s} cx="0" cy={8 * s} r="3.1" />
                      ))}
                    </g>
                  ))}
                </svg>
              </button>
            </div>
          )
        })}
      </section>
    </div>
  )
}
