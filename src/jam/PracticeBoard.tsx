import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, ChevronDown, Radio } from 'lucide-react'
import { names, spell } from '../music'
import { Term } from '../Theory'
import { Board } from '../Board'
import { Recorder, Timeline } from './Recorder'
import { Coach, ChordGuide } from './Coach'
import type { JamSession } from './useJamSession'

export default function PracticeBoard({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const {
    record,
    root,
    scale,
    g,
    stop,
    plan,
    display,
    setDisplay,
    following,
    chord,
    take,
    captureNote,
    replay,
    active,
    target,
  } = session
  const [theoryOpen, setTheoryOpen] = useState(false)
  const [targetsOnly, setTargetsOnly] = useState(true)
  return (
    <section className="jam-lab">
      <div className="row spaced jam-settings">
        <div className="row">
          <h2 className="row">
            <Radio size={21} color="var(--lime)" />
            {record ? (
              names[root] + ' ' + scale.name
            ) : (
              <Term
                topic={g.scale === 4 ? 'blues' : g.scale === 0 ? 'pentatonic' : 'key'}
                root={root}
                label={names[root] + ' ' + scale.name}
                detail={
                  g.scale === 4
                    ? t('bluesDetail', { flat: spell(root, 6), key: names[root], fifth: spell(root, 7) })
                    : t('scaleDetail', {
                        notes: scale.steps.map((i) => spell(root, i)).join(t('listSep')),
                        key: names[root],
                        scale: scale.name,
                      })
                }
                pitches={scale.steps.map((i) => root + 48 + i)}
                onOpen={() => stop(true)}
              />
            )}
          </h2>
          <div className="seg">
            {plan && (
              <button
                className={targetsOnly ? 'on' : ''}
                aria-pressed={targetsOnly}
                onClick={() => {
                  setTargetsOnly(true)
                  setDisplay('names')
                }}
              >
                {t('targets')}
              </button>
            )}
            {(['names', 'degrees', 'follow'] as const).map((label) => {
              if (plan && label === 'follow') return null
              const selected = !(plan && targetsOnly) && display === label
              return (
                <button
                  key={label}
                  className={selected ? 'on' : ''}
                  aria-pressed={selected}
                  title={label === 'follow' ? t('followTip') : undefined}
                  onClick={() => {
                    setDisplay(label)
                    setTargetsOnly(false)
                  }}
                >
                  {t(plan && label === 'names' ? 'allNames' : label)}
                </button>
              )
            })}
          </div>
        </div>
        <Recorder session={session} />
      </div>
      <Timeline session={session} />
      <Coach session={session} />
      <Board
        root={following ? chord.key : root}
        tonic={following ? chord.tones[0] : undefined}
        mode={following ? chord.kind : g.scale}
        frets={Math.max(12, ...take.map((n) => n.spot.f))}
        numbered={display === 'degrees'}
        onPick={captureNote}
        playing={replay}
        follow
        active={active}
        target={target}
        positions={plan && targetsOnly ? plan.targets : undefined}
      />
      <div className="row spaced board-bottom">
        <div className="legend">
          {!(plan && targetsOnly) && (
            <>
              <span>
                <i />
                {following ? t('chordRoot', { note: chord.tones[0] }) : t('tonic', { note: names[root] })}
              </span>
              <span>
                <i />
                {following ? t('otherChord') : t('otherScale')}
              </span>
            </>
          )}
          {target && (
            <span className="jam-goal-dot">
              <i />
              {t('lessonTarget', { note: target.name })}
            </span>
          )}
        </div>
        <button
          className="text-link jam-theory-toggle"
          aria-expanded={theoryOpen}
          onClick={() => setTheoryOpen(!theoryOpen)}
        >
          <BookOpen size={17} />
          {t('practice')}
          <ChevronDown size={16} />
        </button>
      </div>
      {theoryOpen && <ChordGuide session={session} />}
    </section>
  )
}
