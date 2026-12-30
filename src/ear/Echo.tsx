import { Delete } from 'lucide-react'
import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { echoFrets, names } from '../music'
import { audio } from '../audio'
import { PlayIcon } from '../ui'
import type { EarSession } from './useEarSession'

export function EchoEntry({ round }: { round: EarSession }) {
  const { t } = useTranslation('ear')
  const {
    session: { typed, heard, firstTry },
    q,
    mine,
    position,
    update,
    transport,
    listen,
    respond,
  } = round
  return (
    <div className="echo-area">
      <div className="echo-seq">
        {q.notes.map((_, i) => (
          <b key={i} data-active={mine && position === i}>
            {typed[i] ? typed[i] - 59 : '–'}
          </b>
        ))}
        <button
          className="icon"
          aria-label={t('backspace')}
          disabled={!typed.length}
          onClick={() => {
            transport.stop()
            update({ typed: typed.slice(0, -1) })
          }}
        >
          <Delete size={19} />
        </button>
      </div>
      <div className="echo-notes">
        {echoFrets.map((f) => (
          <button
            key={f}
            disabled={!heard || typed.length === q.notes.length}
            onClick={() => {
              transport.stop()
              audio.note(59 + f, undefined, 1, 0.86, 2)
              update({ typed: [...typed, 59 + f] })
            }}
          >
            <strong>{names[(59 + f) % 12]}</strong>
            {t('position', { string: 2, fret: f })}
          </button>
        ))}
      </div>
      <div className="row listen">
        <button className="outline" disabled={!typed.length} onClick={() => listen('input')}>
          <PlayIcon active={mine} />
          {mine ? t('stopInput') : t('hearInput')}
        </button>
        <button className="primary" disabled={typed.length !== 4} onClick={() => respond(0)}>
          {firstTry ? t('retryCheck') : t('check')}
        </button>
      </div>
    </div>
  )
}

export function EchoHistory({ round, children }: { round: EarSession; children: ReactNode }) {
  const { t } = useTranslation('ear')
  const {
    session: { typed, firstTry },
    q,
    mine,
    position,
    update,
    transport,
    showHint,
    answered,
  } = round
  return (
    <details className="echo-history" key={String(answered)}>
      <summary>{answered ? t('showNotes') : t('showFirst')}</summary>
      {children}
      {firstTry && (
        <div className="echo-original row">
          {t('firstFrets')} · {firstTry.map((n) => n - 59).join(' → ')}
          {!answered && (
            <button
              className="text-link"
              onClick={() => {
                transport.stop()
                showHint(false)
                update({ typed: firstTry, picked: 0, firstTry: undefined })
              }}
            >
              {t('restore')}
            </button>
          )}
        </div>
      )}
      {answered && (
        <div className="echo-seq">
          <span>
            {firstTry ? t('retry') : t('first')} · {t('fretsString')}
          </span>
          {q.notes.map((n, i) => (
            <b key={i} className={typed[i] === n ? 'yes' : 'no'} data-active={mine && position === i}>
              {typed[i] - 59}
            </b>
          ))}
        </div>
      )}
    </details>
  )
}
