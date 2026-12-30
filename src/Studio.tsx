import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Box, ChevronDown } from 'lucide-react'
import { Board, BoardIcon } from './Board'
import { NoteLens } from './Theory'
import TabScore from './TabScore'
import { hz, names, scales, strings } from './music'
import { positionLabel } from './fretText'
import { CoachTransport, StudyTransport } from './studio/StudyTransport'
import { useStudy } from './studio/useStudy'
import { StudyOptions, StudyPicker } from './studio/StudyDialogs'
import './studio.css'

export default function Studio() {
  const { t } = useTranslation('studio')
  const [overview, view] = useState(false)
  const [fallback, unavailable] = useState(false)
  const [dialog, open] = useState<'options' | 'exercise'>()
  const study = useStudy()
  const { root, mode, numbered, active, playing, frets, positions, playNote } = study
  const { coach, finished, at, offScore, groups, chords, effectiveBpm, go, choose } = study
  const { target, studyPitch, feedback, touched, midi, pause } = study
  const title = names[root] + ' ' + scales[mode].name
  return (
    <section className="studio" aria-label={t('studio')}>
      <div className="page-heading studio-top">
        <div className="study-title">
          <div className="study-heading">
            <h1>
              <button onClick={() => open('exercise')} aria-label={t('chooseTitle', { name: title })}>
                {title}
                <ChevronDown size={23} />
              </button>
            </h1>
            <NoteLens root={root} mode={mode} onOpen={pause} />
          </div>
          <p aria-live="polite">
            {target ? (
              <>
                <strong className="coach-target">
                  {studyPitch(strings[target[0] - 1] + target[1])} · {positionLabel(target[0], target[1])}
                </strong>
                {feedback || t('whatToPlay')}
              </>
            ) : (
              feedback ||
              (touched && midi ? (
                <>
                  <strong>{studyPitch(midi)}</strong>
                  <span className="spot-frequency">
                    {' '}
                    · {positionLabel(touched.s + 1, touched.f)} · {hz(midi).toFixed(1)} Hz ·{' '}
                  </span>
                  <NoteLens root={root} mode={mode} midi={midi} onOpen={pause} />
                </>
              ) : numbered ? (
                t('numbered', { note: names[root] })
              ) : (
                t('tip' + mode)
              ))
            )}
          </p>
        </div>
        <div className="studio-switch">
          {fallback ? (
            <span className="muted">{t('fallback')}</span>
          ) : (
            <div className="view-tabs">
              <button aria-pressed={!overview} onClick={() => view(false)}>
                <BoardIcon />
                {t('neck')}
              </button>
              <button aria-pressed={overview} onClick={() => view(true)}>
                <Box size={21} />
                {t('full')}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="stage">
        <Board
          {...{ root, mode, active, numbered, overview, frets, positions }}
          playing={playing || !!target}
          follow
          onPick={playNote}
          onUnavailable={() => unavailable(true)}
        />
      </div>
      <div className={coach ? 'console coaching' : 'console'}>
        <TabScore
          steps={groups}
          active={(coach && finished) || offScore ? -1 : at}
          bpm={effectiveBpm}
          chords={chords}
          onSelect={(i) => go(i)}
        />
        {coach ? (
          <CoachTransport study={study} />
        ) : (
          <StudyTransport study={study} onOptions={() => open('options')} />
        )}
      </div>

      {dialog === 'exercise' && (
        <StudyPicker
          root={root}
          mode={mode}
          coach={coach && !finished}
          choose={choose}
          close={() => open(undefined)}
        />
      )}
      {dialog === 'options' && <StudyOptions study={study} close={() => open(undefined)} />}
    </section>
  )
}
