import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, SlidersHorizontal } from 'lucide-react'
import { audio } from './audio'
import { dayKey, read, save, shiftDate } from './music'
import { Modal } from './ui'

type Log = Record<string, number>

export function usePracticeLog() {
  const [log, update] = useState(() => read<Log>('log', {}))
  useEffect(() => {
    let active = 0
    let tick = Date.now()
    const touch = () => {
      active = Date.now()
    }
    const input = (e: Event) => {
      if (document.querySelector('dialog[open]')) return
      if (e.type === 'scroll') {
        if (location.hash.startsWith('#/courses/')) touch()
      } else if (
        e.target instanceof Element &&
        e.target.closest(
          '.ft-hit, .lesson-body button, .ear-game button, .tr-panel button, .tr-panel input, .tl-layout button, .tl-layout input, .hunt-row button, .chords button, .theory-strip button'
        )
      )
        touch()
    }
    function commit() {
      const now = Date.now()
      const listening =
        audio.sounding || Array.from(document.querySelectorAll('audio')).some((el) => !el.paused)
      if (!document.hidden && (now - active <= 10000 || listening)) {
        const day = dayKey()
        const data = read<Log>('log', {})
        data[day] = (data[day] || 0) + Math.max(0, Math.min(2, (now - tick) / 1000))
        save('log', data)
        update(data)
      }
      tick = now
    }
    const timer = window.setInterval(commit, 1000)
    document.addEventListener('click', input)
    document.addEventListener('change', input)
    window.addEventListener('practice', touch)
    window.addEventListener('scroll', input)
    return () => {
      clearInterval(timer)
      document.removeEventListener('click', input)
      document.removeEventListener('change', input)
      window.removeEventListener('practice', touch)
      window.removeEventListener('scroll', input)
    }
  }, [])
  return log
}

function getStreak(log: Log) {
  let days = 0
  let offset = log[dayKey()] >= 60 ? 0 : 1
  while (log[dayKey(shiftDate(-offset))] >= 60) {
    days++
    offset++
  }
  return days
}

function Week({ log }: { log: Log }) {
  const { t, i18n } = useTranslation()
  const formatter = new Intl.DateTimeFormat(i18n.language, {
    weekday: i18n.language === 'en' ? 'short' : 'narrow',
  })
  const today = (new Date().getDay() + 6) % 7
  return (
    <div className="week">
      {Array.from({ length: 7 }, (_, i) => {
        const d = shiftDate(i - today)
        const count = Math.floor((log[dayKey(d)] || 0) / 60)
        return (
          <div
            key={i}
            title={dayKey(d) + ' · ' + t('minutes', { n: count })}
            className={i === today ? 'today' : ''}
          >
            <span>{formatter.format(d)}</span>
            <b className={count ? 'done' : ''}>{count ? <Check size={15} strokeWidth={3} /> : d.getDate()}</b>
          </div>
        )
      })}
    </div>
  )
}

export function PracticeLog({
  log,
  goal,
  completed,
  saveGoal,
  close,
}: {
  log: Log
  goal: number
  completed: number
  saveGoal: (n: number) => void
  close: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(goal)
  const seconds = log[dayKey()] || 0
  return (
    <Modal title={t('logTitle')} close={close}>
      <div className="stats">
        <div>
          <strong>{Math.floor(Object.values(log).reduce((a, b) => a + b, 0) / 60)}</strong>
          <small>{t('total')}</small>
        </div>
        <div>
          <strong>
            {completed}
            <small> / 24</small>
          </strong>
          <small>{t('quizzes')}</small>
        </div>
        <div>
          <strong>{getStreak(log)}</strong>
          <small>{t('streak')}</small>
        </div>
      </div>
      <Week log={log} />
      <h3 className="row">
        <SlidersHorizontal size={18} /> {t('goal')}
      </h3>
      <div className="seg goal-options">
        {[5, 10, 15, 20, 30, 45, 60].map((v) => (
          <button key={v} className={v === draft ? 'on' : ''} onClick={() => setDraft(v)}>
            {v}
          </button>
        ))}
      </div>
      <p className="muted">
        {t('statistics', { m: Math.floor(seconds / 60), s: Math.floor(seconds % 60), goal: draft })}
      </p>
      <button
        className="primary"
        onClick={() => {
          saveGoal(draft)
          close()
        }}
      >
        <Check size={17} />
        {t('saveGoal')}
      </button>
    </Modal>
  )
}
