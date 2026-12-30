import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Crosshair, Lightbulb, Timer, Trophy, Volume2 } from 'lucide-react'
import { Board, type Spot } from './Board'
import { audio } from './audio'
import { names, pitch, strings, touchPractice, useSaved } from './music'
import { useFeedback } from './useFeedback'

function newTarget(frets: number, prev?: Spot) {
  const possible: Spot[] = []
  strings.forEach((base, s) => {
    for (let f = 1; f <= frets; f++) {
      if (s === prev?.s && f === prev.f) continue
      if (frets > 5 || names[(base + f) % 12].length === 1) possible.push({ s, f })
    }
  })
  return possible[Math.floor(Math.random() * possible.length)]
}

export default function NoteHunt({ zoom }: { zoom: React.ReactNode }) {
  const { t } = useTranslation('board')
  const [frets, range] = useState(5)
  const [best, record] = useSaved('hunt', [0, 0])
  const [target, setTarget] = useState<Spot>()
  const [remaining, time] = useState(60)
  const [points, score] = useState(0)
  const [combo, chain] = useState(0)
  const [hint, reveal] = useState(false)
  const [message, say] = useFeedback('board')
  const limit = useRef(0)
  const running = Boolean(target)
  const level = frets === 5 ? 0 : 1
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((limit.current - performance.now()) / 1000))
      time(left)
      if (!left) setTarget(undefined)
    }, 150)
    return () => clearInterval(timer)
  }, [running])
  function start(e: React.MouseEvent<HTMLButtonElement>) {
    touchPractice()
    if (!e.detail)
      e.currentTarget.closest('.hunt')?.querySelector<HTMLButtonElement>('.cell[tabindex="0"]')?.focus()
    limit.current = performance.now() + 60000
    setTarget(newTarget(frets))
    time(60)
    score(0)
    chain(0)
    reveal(false)
    say('')
  }
  function check({ s, f }: Spot) {
    if (!target) return
    if (target.s === s && target.f === f) {
      const earned = hint ? 1 : 10 + Math.min(combo, 5) * 2
      say('correct', { string: s + 1, fret: f, note: names[(strings[s] + f) % 12], points: earned })
      score(points + earned)
      if (points + earned > best[level]) record(best.map((v, i) => (i === level ? points + earned : v)))
      chain(hint ? 0 : combo + 1)
      reveal(false)
      setTarget(newTarget(frets, target))
    } else {
      chain(0)
      const distance = target.f - f
      const actual = strings[s] + f
      if (s !== target.s)
        say(actual === strings[target.s] + target.f ? 'match' : 'highlight', { string: target.s + 1 })
      else say(distance > 0 ? 'tooLow' : 'tooHigh', { note: pitch(actual), count: Math.abs(distance) })
    }
  }
  return (
    <div className="hunt">
      <div className="row board-bar">
        <h2 aria-live="polite">
          {target ? (
            <>
              {t('find', { string: target.s + 1 })}{' '}
              <strong>{names[(strings[target.s] + target.f) % 12]}</strong>
            </>
          ) : remaining === 0 ? (
            t('score', { n: points })
          ) : (
            t('howMany')
          )}
        </h2>
        {target ? (
          <>
            <span className="row hunt-clock">
              <Timer size={16} />
              {remaining}s
            </span>
            <button
              className="outline"
              onClick={() => {
                touchPractice()
                audio.note(strings[target.s] + target.f, undefined, 1.2, 0.86, target.s + 1)
              }}
            >
              <Volume2 size={15} />
              {t('listenTarget')}
            </button>
            <button
              className="text-link"
              onClick={() => {
                time(0)
                setTarget(undefined)
                reveal(false)
              }}
            >
              {t('end')}
            </button>
          </>
        ) : (
          <>
            <div className="seg">
              <button className={!level ? 'on' : ''} aria-pressed={!level} onClick={() => range(5)}>
                {t('first5')}
              </button>
              <button className={level ? 'on' : ''} aria-pressed={!!level} onClick={() => range(12)}>
                {t('first12')}
              </button>
            </div>
            <button className="primary" onClick={start}>
              <Crosshair size={16} />
              {remaining === 0 ? t('newGame') : t('play')}
            </button>
          </>
        )}
        {zoom}
      </div>
      <Board
        root={0}
        mode={0}
        hidden
        follow
        frets={frets}
        targetString={target?.s}
        onPick={check}
        active={hint && target ? [target] : []}
      />
      <div className="row spaced hunt-row">
        {target ? (
          <>
            <span className="muted" role="status">
              {message || t('count')}
            </span>
            <div className="row hunt-score">
              <b>{t('points', { n: points })}</b> {t('streak', { n: combo })}
              <button
                className="outline"
                disabled={hint}
                onClick={() => {
                  reveal(true)
                  audio.note(strings[target.s] + target.f, undefined, 1.2, 0.86, target.s + 1)
                  say('hintText', {
                    from: names[strings[target.s] % 12],
                    fret: target.f,
                    to: names[(strings[target.s] + target.f) % 12],
                  })
                }}
              >
                <Lightbulb size={15} />
                {t('hint')}
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="muted">
              {t(level ? 'allNotes' : 'naturals')} {t('bonus')}
            </span>
            <span className="muted">
              <Trophy size={16} />
              {t('record', { n: best[level] })}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
