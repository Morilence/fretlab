import { Eye, EyeOff, Headphones, Repeat } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audio } from '../audio'
import { Board, type Spot } from '../Board'
import { lessons } from '../lessons'
import { pitch, strings, useSaved } from '../music'
import TabScore from '../TabScore'
import { PlayIcon } from '../ui'
import { pickStep, useLessonPlayback } from './playback'

// Each excerpt points to slots in the original tab to keep the cursor and fingering in sync.
const excerpts = [
  [0, 5],
  [0, 1, 0, 2],
  [0, 1, 2, 3],
  [0, 1, 2],
  [0, 1, 2, 3],
  [2, 3, 4, 5],
  [0, 1, 2, 3],
  [2, 5],
  [2, 6, 3, 7],
  [1, 3, 5],
  [0, 3, 4, 7],
  [0, 1, 5, 6],
  [2, 3, 6, 7],
  [0, 1, 4, 5],
  [0, 1, 2, 0],
  [],
  [],
  [1, 2, 3, 4],
  [0, 3, 4, 7],
  [0, 4, 0, 4],
  [2, 3, 6, 7],
  [0, 4, 6],
  [2, 6],
  [0, 2, 4, 6],
]

export function Demo({ index }: { index: number }) {
  const { steps, bpm, caption } = lessons[index].demo
  const playback = useLessonPlayback()
  const { t } = useTranslation('courses')
  const [speed, setSpeed] = useSaved('lesson.' + index + '.speed', 1)
  const [blind, setBlind] = useState(index >= 16 && index < 20)
  const [loop, setLoop] = useSaved('lesson.' + index + '.loop', false)
  const [focus, setFocus] = useState(-1)
  const [pressed, setPressed] = useState<Spot>()
  const [excerpt, isolate] = useState(false)
  const sequence = excerpts[index]
  const cue = t('focus' + (index + 1))
  const position = playback.playing ? (excerpt ? sequence[playback.pos] : playback.pos) : focus
  const active = index === 21 && position === 7 ? 6 : position
  // Lesson tempos count slots. The metronome marking in TAB counts quarter notes.
  const division = index === 4 || index === 5 || index === 16 ? 2 : index === 23 ? 0.5 : 1
  const fingerings = steps.map((group) => group.map(([s, f]) => ({ s: s - 1, f })))
  const positions = fingerings.flat()
  const sounding = pressed ? [pressed] : (fingerings[active] ?? [])
  function play(rate: number, repeat: boolean) {
    setPressed(undefined)
    setFocus(-1)
    isolate(false)
    playback.play(index, rate, repeat)
  }
  return (
    <div className="demo">
      <div className="row spaced">
        <h2 className="row">
          <Headphones size={20} color="var(--lime)" />
          {t('demo')}
        </h2>
        {sequence.length > 0 && (
          <button
            className="text-link lesson-listen"
            title={blind ? undefined : cue}
            onClick={() => {
              if (playback.playing && excerpt) return playback.stop()
              setPressed(undefined)
              setFocus(-1)
              isolate(true)
              playback.play(index, speed, false, sequence)
            }}
          >
            <PlayIcon size={12} active={playback.playing && excerpt} />
            {playback.playing && excerpt ? t('stop') : t('focus')}
          </button>
        )}
        <button className="text-link" onClick={() => setBlind(!blind)}>
          {blind ? <Eye size={16} /> : <EyeOff size={16} />}
          {blind ? t('show') : t('hide')}
        </button>
      </div>
      <p>{playback.playing && (!sequence.length || (excerpt && !blind)) ? cue : caption}</p>
      <div className="lesson-demo">
        {blind ? (
          <div className="blind">
            <Headphones size={32} />
            <strong>{playback.playing ? t('count') : t('hum')}</strong>
            <div className="blind-pulses" aria-hidden>
              {steps.map((_, i) => (
                <i key={i} className={i === position ? 'now' : ''} />
              ))}
            </div>
          </div>
        ) : (
          <>
            <Board
              root={0}
              mode={13}
              positions={positions}
              frets={Math.max(8, ...positions.map((p) => p.f))}
              active={sounding}
              playing={playback.playing}
              follow
              onPick={(spot) => {
                if (playback.playing) playback.stop()
                setPressed(spot)
                setFocus(fingerings.findIndex((group) => group.some((p) => p.s === spot.s && p.f === spot.f)))
              }}
            />
            <TabScore
              compact
              steps={steps}
              active={active}
              division={division}
              joinedPairs={index === 21 ? [false, false, false, true] : undefined}
              bpm={+((bpm * speed) / division).toFixed(2)}
              beats={index === 7 ? 3 : 4}
              onSelect={(i) => {
                playback.stop()
                setPressed(undefined)
                setFocus(i)
                pickStep(index, i, audio.now() + 0.035, speed)
              }}
            />
          </>
        )}
      </div>
      {!blind && (
        <div className="demo-info">
          {active >= 0 || pressed
            ? sounding
                .map(({ s, f }) => t('location', { string: s + 1, fret: f, pitch: pitch(strings[s] + f) }))
                .join('   ·   ') || (index === 5 && active === 4 ? t('hold') : t('rest'))
            : t('playHint')}
        </div>
      )}
      <div className="row demo-actions">
        <button
          className="primary"
          onClick={() => (playback.playing && !excerpt ? playback.stop() : play(speed, loop))}
        >
          <PlayIcon active={playback.playing && !excerpt} />
          {playback.playing && !excerpt ? t('stopDemo') : t('playDemo')}
        </button>
        <button
          className={'outline' + (loop ? ' active' : '')}
          aria-pressed={loop}
          onClick={() => {
            if (playback.playing && !excerpt) play(speed, !loop)
            setLoop(!loop)
          }}
        >
          <Repeat size={16} />
          {t('loop')}
        </button>
        <div className="seg">
          {[0.5, 0.75, 1].map((v) => (
            <button
              className={v === speed ? 'on' : ''}
              key={v}
              onClick={() => {
                if (v === speed) return
                if (playback.playing) {
                  if (excerpt) playback.stop()
                  else play(v, loop)
                }
                setSpeed(v)
              }}
            >
              {v}×
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
