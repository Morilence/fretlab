import { ArrowRight, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { names, pitch } from '../music'
import { Term } from '../Theory'
import { feedback, semitoneDistance } from './feedback'
import type { EarSession } from './useEarSession'

export default function AnswerFeedback({ round }: { round: EarSession }) {
  const { t } = useTranslation('ear')
  const {
    mode,
    q,
    session: { picked, typed, firstTry },
    wrong,
    echo,
    correct,
    retry,
    exampleRoot,
    transport,
    update,
    normal,
    listen,
    last,
    next,
  } = round
  return (
    <div className="result">
      <div>
        {echo && correct ? (
          <a className="outline" href={'#/tab?echo=' + q.notes.map((n) => n - 59).join('')}>
            {t('harmonize')} <ArrowRight size={14} />
          </a>
        ) : (
          <p>
            {feedback(t, mode, q, picked, typed, wrong)}
            <Term
              topic={
                mode === 2 ? (q.answer === 2 ? 'seventh' : 'third') : mode === 1 ? 'interval' : 'semitone'
              }
              label={
                retry
                  ? t('compareNote', { number: wrong + 1 })
                  : mode === 2
                    ? t('learnChord')
                    : mode === 1
                      ? t('learnInterval')
                      : t('learnSemitone')
              }
              root={exampleRoot}
              detail={
                retry
                  ? t('compareDetail', {
                      start: pitch(typed[wrong]),
                      end: pitch(q.notes[wrong]),
                      distance: semitoneDistance(t, typed[wrong] - q.notes[wrong]),
                    })
                  : undefined
              }
              spelling={retry ? names.map((_, i) => names[(exampleRoot + i) % 12]) : undefined}
              pitches={
                retry
                  ? [typed[wrong], q.notes[wrong]]
                  : mode === 1 || mode === 2
                    ? q.notes
                    : [q.notes[0], q.notes[0] + 1, q.notes[0] + 2]
              }
              together={mode === 2}
              onOpen={transport.stop}
            />
          </p>
        )}
        {mode === 2 && (
          <a className="text-link" href={`#/tools/chords?root=${q.root % 12}&type=${q.answer}`}>
            {t('seeChord', { chord: names[q.root % 12] + ['', 'm', '7'][q.answer] })}
            <ArrowRight size={14} />
          </a>
        )}
      </div>
      <div className="row result-actions">
        {retry && (
          <button
            className="primary"
            onClick={() => {
              update({ firstTry: firstTry ?? typed, typed: [], picked: -1 })
              if (!normal) listen()
            }}
          >
            <RefreshCw size={16} />
            {t('tryAgain')}
          </button>
        )}
        <button className={retry ? 'outline' : 'primary'} onClick={next}>
          {last ? t('results') : t('next')}
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  )
}
