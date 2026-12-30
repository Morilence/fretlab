import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Check, CircleHelp, Maximize2, Minimize2, RotateCcw, Volume2 } from 'lucide-react'
import { audio } from './audio'
import { lessons as course } from './lessons'
import { Board, Legend, type Spot } from './Board'
import { positionLabel } from './fretText'
import { NoteLabels } from './NoteLabels'
import NoteHunt from './NoteHunt'
import {
  degrees,
  hz,
  names,
  pitch,
  read,
  scales,
  spell,
  strings,
  strum,
  useSaved,
  useTransport,
} from './music'
import { Modal, PlayIcon, Select } from './ui'
import { NoteLens, Term } from './Theory'

// The first pass uses the exact strings and frets printed on the lesson TAB.
function phrase(lesson: number, start = 0, end?: number) {
  return course[lesson].demo.steps
    .slice(start, end)
    .flatMap((step) => step.map(([s, f]) => ({ s: s - 1, f })))
}

type Drill = { title: string; spots: Spot[]; root?: number }
const drills: Record<number, Drill[]> = {
  0: [
    { title: 'openNames', spots: phrase(0) },
    { title: 'highG', spots: [{ s: 0, f: 3 }] },
  ],
  1: [
    { title: 'highScale', spots: phrase(1) },
    { title: 'secondString', spots: [0, 1, 3].map((f) => ({ s: 1, f })) },
  ],
  2: [
    { title: 'sameE', spots: phrase(2, 8) },
    { title: 'sameB', spots: phrase(2, 6, 8) },
  ],
  3: [
    { title: 'octaveG', spots: phrase(3, 0, 3) },
    {
      title: 'octaveC',
      spots: [
        { s: 4, f: 3 },
        { s: 2, f: 5 },
        { s: 0, f: 8 },
      ],
    },
  ],
  7: [
    { title: 'playG5', spots: phrase(7, 0, 2) },
    { title: 'playA5', spots: phrase(7, 3, 5) },
    {
      title: 'playC5',
      spots: [
        { s: 4, f: 3 },
        { s: 3, f: 5 },
      ],
    },
  ],
  12: [
    { title: 'majorC', spots: phrase(12), root: 0 },
    { title: 'majorG', spots: [...scales[2].steps, 12].map((f) => ({ s: 2, f })), root: 7 },
  ],
  13: [
    { title: 'singC', spots: phrase(13, 0, 4), root: 0 },
    { title: 'singG', spots: phrase(13, 4), root: 7 },
    { title: 'singD', spots: [4, 0, 2, 7].map((f) => ({ s: 3, f })), root: 2 },
  ],
}

const takeaways: Record<number, string> = {
  0: 'openSummary',
  1: 'fretSummary',
  2: 'unisonSummary',
  3: 'octaveSummary',
  7: 'fifthSummary',
  12: 'scaleSummary',
  13: 'degreeSummary',
}

export default function Lab({ lesson, challengeOpen = false }: { lesson?: number; challengeOpen?: boolean }) {
  const { t } = useTranslation('board')
  const [expanded, expand] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) expand(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [expanded])
  const zoom = (
    <button
      className="icon zoom"
      aria-label={expanded ? t('collapse') : t('expand')}
      onClick={() => expand(!expanded)}
    >
      {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
    </button>
  )
  return (
    <section className={'panel lab' + (expanded ? ' expanded' : '')}>
      <div className="lab-main">
        {challengeOpen ? <NoteHunt zoom={zoom} /> : <Explore lesson={lesson} zoom={zoom} />}
      </div>
    </section>
  )
}

function Explore({ lesson, zoom }: { lesson?: number; zoom: React.ReactNode }) {
  const { t } = useTranslation('board')
  const standalone = lesson === undefined
  const groups = standalone ? undefined : drills[lesson]
  const [exploring, explore] = useState(false)
  const [round, changeRound] = useState(0)
  const [step, advance] = useState(0)
  const [wrong, retry] = useState(false)
  const task = exploring ? undefined : groups?.[round]
  const target = task?.spots[step]
  const done = task && !target
  const frets = lesson === 3 ? 17 : lesson === 12 ? 15 : 12
  // Experimenting with a different key must not transpose the score reader.
  const [key, setRoot] = useSaved(
    'lab.root',
    standalone ? read('root', 9) : lesson === 3 || lesson === 7 ? 7 : 0,
    standalone
  )
  const [scale, setMode] = useSaved(
    'lab.mode',
    standalone ? read('mode', 0) : lesson >= 12 ? 2 : 13,
    standalone
  )
  const [showDegrees, setNumbered] = useSaved(
    'lab.numbered',
    standalone ? read('numbered', false) : lesson === 13,
    standalone
  )
  const root = task ? (task.root ?? 0) : key
  const mode = task ? (task.root === undefined ? 13 : 2) : scale
  const numbered = task ? lesson === 13 : showDegrees
  const [note, setNote] = useState<Spot>()
  const [help, showHelp] = useState(false)
  const transport = useTransport()
  const chord = mode >= 8 && mode < 13
  const first = root >= 4 ? root + 36 : root + 48
  const steps = scales[mode].steps
  const bass = first >= strings[4] ? 4 : 5
  const intervals = chord ? [0, 7, steps[3] ?? 12, steps[1] + 12] : [...steps, 12]
  const spots =
    task?.spots ??
    intervals.map((interval, i) => {
      const s = chord ? bass - i : strings.findIndex((v) => first + interval >= v)
      return { s, f: first + interval - strings[s] }
    })
  const together = transport.playing && (chord || (task && lesson === 7 && transport.pos === spots.length))
  const current = transport.playing ? spots[together ? 0 : transport.pos] : note
  const midi = current ? strings[current.s] + current.f : 0
  const distance = (midi - root + 12) % 12
  const sameNote =
    !task &&
    current &&
    strings
      .flatMap((base, s) => {
        const f = midi - base
        return s !== current.s && f >= 0 && f <= frets ? [{ s, f }] : []
      })
      .sort((a, b) => Math.abs(a.f - current.f) - Math.abs(b.f - current.f))[0]
  const named = mode !== 13 && steps.includes(distance) ? spell(root, distance) : names[midi % 12]
  function reset() {
    transport.stop()
    setNote(undefined)
    retry(false)
  }
  function listen() {
    if (transport.playing) return reset()
    setNote(undefined)
    retry(false)
    const notes = spots.map(({ s, f }) => strings[s] + f)
    if (chord) return transport.start(1, 1.8, (_, at) => strum(notes, at))
    const beat = task && lesson !== undefined ? 60 / course[lesson].demo.bpm : 0.52
    transport.start(notes.length + Number(!!task && lesson === 7), beat, (i, at) => {
      if (i === notes.length) strum(notes, at, beat, 0.7, 0)
      else audio.note(notes[i], at, beat, 0.86, spots[i].s + 1)
    })
  }
  function pick(p: Spot) {
    if (transport.playing) transport.stop()
    setNote(p)
    if (!target || !task) return
    const matched = p.s === target.s && p.f === target.f
    retry(!matched)
    if (!matched) return
    if (step + 1 === task.spots.length && groups?.[round + 1]) {
      changeRound(round + 1)
      advance(0)
    } else advance(step + 1)
  }
  return (
    <div className="lab-explore" data-guided={task ? '' : undefined}>
      <div className="board-bar row">
        {task && groups ? (
          <div className="row board-prompt">
            <span>{done ? <Check size={15} /> : t('round', { n: round + 1, total: groups.length })}</span>
            <h2>{t(done && lesson !== undefined ? takeaways[lesson] : task.title)}</h2>
          </div>
        ) : (
          <div className="row board-settings">
            <Select
              label={t('root')}
              value={root}
              options={names}
              onChange={(v) => {
                reset()
                setRoot(v)
              }}
            />
            <Select
              label={t('pickScale')}
              value={mode}
              options={scales.map((s) => s.name)}
              onChange={(v) => {
                reset()
                setMode(v)
              }}
            />
            <NoteLabels numbered={numbered} onChange={setNumbered} />
            <button className="icon help" aria-label={t('help')} onClick={() => showHelp(true)}>
              <CircleHelp size={17} />
            </button>
          </div>
        )}
        {groups && (
          <button
            className="outline"
            onClick={() => {
              reset()
              explore(!exploring)
            }}
          >
            {exploring ? t('return') : t('free')}
          </button>
        )}
        {zoom}
      </div>
      <Board
        follow
        playing={transport.playing}
        frets={frets}
        root={root}
        mode={mode}
        numbered={numbered}
        positions={task?.spots}
        target={transport.playing ? undefined : target}
        active={together ? spots : current && (transport.playing || !task || done) ? [current] : []}
        onPick={pick}
      />
      <div className="row board-bottom">
        {task ? (
          <div className="row board-progress" role="status">
            {transport.playing ? (
              <span>
                {t('demo')} · {together ? t('allTogether') : `${transport.pos + 1} / ${spots.length}`}
              </span>
            ) : target ? (
              <>
                <div className="row board-count" aria-label={t('played', { n: step, total: spots.length })}>
                  {spots.map((_, i) => (
                    <i key={i} data-passed={i < step || undefined} data-now={i === step || undefined} />
                  ))}
                </div>
                <span>
                  {t('next')}{' '}
                  <b>
                    {positionLabel(target.s + 1, target.f)} · {names[(strings[target.s] + target.f) % 12]}
                  </b>
                </span>
              </>
            ) : (
              <button
                className="text-link"
                onClick={() => {
                  reset()
                  changeRound(0)
                  advance(0)
                }}
              >
                <RotateCcw size={15} />
                {t('again')}
              </button>
            )}
          </div>
        ) : (
          <Legend root={root} />
        )}
        <div className="readout">
          {current ? (
            <>
              <strong>{pitch(midi, named)}</strong> {positionLabel(current.s + 1, current.f)}
              {wrong && target ? (
                <span className="board-correction">
                  {target.s !== current.s
                    ? strings[target.s] + target.f === midi
                      ? t('otherString')
                      : t('switchString', { string: target.s + 1 })
                    : t(current.f < target.f ? 'right' : 'left', { n: Math.abs(current.f - target.f) })}
                </span>
              ) : (
                <span>· {hz(midi).toFixed(1)} Hz</span>
              )}
            </>
          ) : done ? (
            t('complete')
          ) : task ? (
            t('follow')
          ) : (
            t('instructions')
          )}
        </div>
        {done && !transport.playing ? (
          <>
            <a className="primary" href={'#/courses/' + lesson + '?quiz=1'}>
              {t('quiz')} <ArrowRight size={15} />
            </a>
          </>
        ) : (
          <button className="outline play-scale" onClick={listen}>
            <PlayIcon active={transport.playing} size={13} />
            {transport.playing ? t('stop') : task ? t('listen') : chord ? t('chord') : t('scale')}
          </button>
        )}
      </div>
      {!task && (
        <>
          <div className="theory-strip">
            {steps.map((step) => (
              <button
                aria-pressed={!!current && distance === step}
                key={step}
                onClick={() => {
                  if (transport.playing) transport.stop()
                  const s = strings.findIndex((base) => first + step >= base)
                  setNote({ s, f: first + step - strings[s] })
                  audio.note(first + step, undefined, 2, 0.86, s + 1)
                }}
              >
                <strong>{mode === 13 ? names[(root + step) % 12] : spell(root, step)}</strong>
                {degrees[step]}
              </button>
            ))}
          </div>
          <div className="lab-compare">
            <NoteLens
              root={root}
              mode={mode}
              midi={note && strings[note.s] + note.f}
              onOpen={transport.stop}
            />
            {sameNote && note && !transport.playing && (
              <button
                className="text-link"
                onClick={() => {
                  transport.stop()
                  audio.note(midi, undefined, 1.3, 0.86, sameNote.s + 1)
                  setNote(sameNote)
                }}
              >
                <Volume2 size={16} />
                {t('sameNote', { string: sameNote.s + 1, fret: sameNote.f })}
              </button>
            )}
            {chord && (
              <a
                className="text-link"
                href={
                  '#/tools/chords?root=' +
                  root +
                  '&type=' +
                  (mode - 8) +
                  (lesson !== undefined ? '&lesson=' + lesson : '')
                }
              >
                {t('fingerings', { name: names[root] + ' ' + scales[mode].name })} <ArrowRight size={15} />
              </a>
            )}
            {numbered && <Term topic="degree" label={t('howDegrees')} root={root} onOpen={transport.stop} />}
          </div>
        </>
      )}
      {help && (
        <Modal title={t('guide')} close={() => showHelp(false)}>
          <p>{t('guideLayout')}</p>
          <p>{t('guideControl')}</p>
          <p>{t('guideColor')}</p>
          {standalone && (
            <a className="primary" href="#/courses/0">
              {t('start')}
            </a>
          )}
        </Modal>
      )}
    </div>
  )
}
