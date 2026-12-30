import { useRef, useState } from 'react'
import { ArrowUp, AudioLines, ChevronDown, Fingerprint, Grid3X3, Play, Square, Volume2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { audio } from '../audio'
import { degrees, names, scales, spell, strings, strum, useTransport } from '../music'
import { Term } from '../Theory'
import { chordShapes, templates } from './chordShapes'
import ChordDiagram from './ChordDiagram'

const qualities = scales.slice(8, 13)

type Defaults = { lesson?: number; root?: number; type?: number }
const role: Record<number, string> = {
  0: 'root',
  3: 'minorThird',
  4: 'majorThird',
  7: 'fifth',
  10: 'minorSeventh',
  11: 'majorSeventh',
}

function changes(t: TFunction, root: number, from: number[], to: number[]) {
  const parts = []
  for (const index of [1, 3]) {
    const before = from[index]
    const after = to[index]
    if (before === after) continue
    if (before === undefined) parts.push(t('addSeventh', { note: spell(root, after) }))
    else if (after === undefined) parts.push(t('removeSeventh', { note: spell(root, before) }))
    else {
      const tone = t(index === 1 ? 'third' : 'seventh')
      parts.push(
        t(after > before ? 'raiseTone' : 'lowerTone', {
          tone,
          from: spell(root, before),
          to: spell(root, after),
        })
      )
    }
  }
  return parts.join(t('joinSteps'))
}

export default function Chords({ lesson, root: initialRoot = -1, type: initialType = -1 }: Defaults) {
  const { t } = useTranslation('tools')
  const diagram = useRef<HTMLElement>(null)
  const [root, setRoot] = useState(
    names[initialRoot] ? initialRoot : lesson === 8 ? 2 : lesson === 11 ? 7 : 0
  )
  const [type, setType] = useState(templates[initialType] ? initialType : lesson === 11 ? 2 : 0)
  const [previous, setPrevious] = useState([1, 0, 3, 2, 2][type])
  const [focus, setFocus] = useState<number | null>(null)
  const [shape, setShape] = useState(0)
  const [action, setAction] = useState<string | number>('')
  const { pos, playing, start, stop } = useTransport()

  const quality = qualities[type]
  const variants = chordShapes(root, type)
  const { frets, fingers, start: first } = variants[shape]
  const pitches = frets.map((fret, i) => (fret < 0 ? -1 : strings[5 - i] + fret))
  const steps = pitches.map((midi) => (midi < 0 ? -1 : (midi - root) % 12))
  const notes = pitches.filter((n) => n >= 0)
  const comparing = playing && action === 'compare'
  const highlight =
    !playing || comparing || action === 'omit'
      ? -1
      : typeof action === 'number'
        ? action
        : action === 'strum'
          ? -2
          : pitches.indexOf(notes[pos])
  const step = highlight >= 0 ? steps[highlight] : (focus ?? quality.steps[3] ?? quality.steps[1])
  const locations = frets.flatMap((fret, i) =>
    steps[i] === step ? [t(fret ? 'fretPosition' : 'openPosition', { string: 6 - i, fret })] : []
  )
  const barre = fingers.indexOf('1') !== fingers.lastIndexOf('1')
  function sound(next: string | number) {
    if (playing && action === next && typeof next === 'string') return stop()
    setAction(next)
    if (typeof next === 'number') {
      setFocus(steps[next])
      start(1, 1.6, (_, at) => audio.note(pitches[next], at, 1.5, 0.86, 6 - next))
    } else if (next === 'compare') {
      start(2, 2, (i, at) => {
        const chord = i === 0 ? qualities[previous] : quality
        strum(
          chord.steps.map((n) => notes[0] + n),
          at,
          1.25,
          0.7,
          0.2
        )
      })
    } else if (next === 'strum') start(1, 2.2, (_, at) => strum(notes, at))
    else
      start(notes.length + 1, 0.45, (i, at) => {
        if (i < notes.length) audio.note(notes[i], at, 1.3)
      })
  }

  return (
    <>
      <section className="tl-panel tl-instrument" ref={diagram}>
        <div className="tl-title">
          <h2 className="tl-chord">
            <strong>
              {names[root]}
              {templates[type].suffix}
            </strong>
            {quality.name}
          </h2>
          <div className="tl-tones">
            {quality.steps.map((tone) => (
              <button
                key={tone}
                aria-label={t('hearTone', { pitch: spell(root, tone), role: t(role[tone]) })}
                aria-pressed={tone === step && !comparing}
                onClick={() => {
                  const index = steps.indexOf(tone)
                  if (index !== -1) return sound(index)
                  setFocus(tone)
                  setAction('omit')
                  start(1, 1.6, (_, at) => audio.note(notes[0] + tone, at, 1.5))
                }}
              >
                <b>{spell(root, tone)}</b>
                {degrees[tone]}
              </button>
            ))}
          </div>
        </div>
        <div className="tl-fingering">
          <ChordDiagram
            frets={frets}
            pitches={pitches}
            steps={steps}
            root={root}
            step={step}
            first={first}
            barre={barre}
            fingers={fingers}
            highlight={highlight}
            sound={sound}
          />
          <div className="tl-guide">
            <h3>
              <b>{spell(root, step)}</b>
              <Term
                topic={step === 0 ? 'root' : step === 7 ? 'chordTone' : step > 7 ? 'seventh' : 'third'}
                label={t(role[step])}
                root={root}
                pitches={step ? [notes[0], notes[0] + step] : notes}
                detail={
                  t('tones', {
                    name: names[root] + templates[type].suffix,
                    notes: quality.steps.map((n) => spell(root, n)).join(t('listSep')),
                  }) +
                  (step
                    ? t('distanceDetail', { root: names[root], note: spell(root, step), steps: step })
                    : '')
                }
                onOpen={stop}
              />
            </h3>
            <div className="tl-interval" aria-label={t('distance', { steps: step })}>
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} data-tone={quality.steps.includes(i)} data-selected={step === i} />
              ))}
            </div>
            <p>{step ? t('distance', { steps: step }) : t('rootTip')}</p>
            <p>{locations.join(t('listSep')) || t('omitted')}</p>
            {!!locations.length && <p>{t('selectToHear')}</p>}
            <details>
              <summary>
                <Fingerprint size={16} />
                {t('shapeHint')}
                <ChevronDown size={16} />
              </summary>
              <p>
                {t('order')}
                <br />
                {t('legend')}
              </p>
              <p>
                {t('fingersLow')}
                <br />
                {t('fingersHigh')}
              </p>
              <p>{barre ? t('barreTip') : root === 0 && type === 2 ? t('omitTip') : t('archTip')}</p>
            </details>
          </div>
        </div>
        <div className="tl-study">
          <button className="tl-audition" onClick={() => sound('compare')}>
            {comparing ? <Square /> : <Volume2 />}
            {comparing ? t('stop') : t('compare')}
            <b data-playing={comparing && pos === 0}>
              {names[root]}
              {templates[previous].suffix}
            </b>
            →
            <b data-playing={comparing && pos === 1}>
              {names[root]}
              {templates[type].suffix}
            </b>
          </button>
          {changes(t, root, qualities[previous].steps, quality.steps)}
        </div>
        <div className="tl-actions">
          {['strum', 'arp'].map((item, i) => (
            <button key={item} className={i ? '' : 'tl-main'} onClick={() => sound(item)}>
              {playing && action === item ? (
                <Square fill="currentColor" />
              ) : i ? (
                <AudioLines />
              ) : (
                <Play fill="currentColor" />
              )}
              {playing && action === item ? t(i ? 'stopArp' : 'stopStrum') : t(item)}
            </button>
          ))}
        </div>
      </section>
      <ChordPicker
        root={root}
        type={type}
        shape={shape}
        notes={notes}
        variants={variants}
        stop={stop}
        view={() => diagram.current?.scrollIntoView({ block: 'start' })}
        selectRoot={(i) => {
          setRoot(i)
          setShape(0)
        }}
        selectType={(i) => {
          if (i !== type) setPrevious(type)
          setFocus(null)
          setType(i)
          setShape(0)
        }}
        selectShape={setShape}
      />
    </>
  )
}

function ChordPicker({
  root,
  type,
  shape,
  notes,
  variants,
  stop,
  view,
  selectRoot,
  selectType,
  selectShape,
}: {
  root: number
  type: number
  shape: number
  notes: number[]
  variants: ReturnType<typeof chordShapes>
  stop: () => void
  view: () => void
  selectRoot: (n: number) => void
  selectType: (n: number) => void
  selectShape: (n: number) => void
}) {
  const { t } = useTranslation('tools')
  return (
    <section className="tl-panel tl-options">
      <div className="tl-chord-header">
        <h2>
          <Grid3X3 />
          {t('chooseChord')}
        </h2>
        <button className="tl-view-chord" onClick={view}>
          {t('seeShape', { chord: names[root] + templates[type].suffix })}
          <ArrowUp size={15} />
        </button>
      </div>
      <div>
        <h3>
          <Term topic="root" label={t('root')} root={root} pitches={notes} onOpen={stop} />
        </h3>
        <div className="tl-roots">
          {names.map((name, i) => (
            <button
              key={name}
              aria-pressed={i === root}
              onClick={() => {
                stop()
                selectRoot(i)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3>{t('quality')}</h3>
        <div className="tl-types">
          {qualities.map((q, i) => (
            <button
              key={i}
              title={q.steps.map((step) => degrees[step]).join(' · ')}
              aria-pressed={i === type}
              onClick={() => {
                stop()
                selectType(i)
              }}
            >
              <b>
                {names[root]}
                {templates[i].suffix}
              </b>
              {q.name}
              <span>{q.steps.map((n) => degrees[n]).join('  ')}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3>{t('voicing')}</h3>
        <div className="tl-choices">
          {variants.map(({ start: fret }, i) => (
            <button
              key={fret}
              aria-pressed={shape === i}
              onClick={() => {
                stop()
                selectShape(i)
              }}
            >
              {t(fret ? 'barre' : 'openChord', { fret })}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
