import { useTranslation } from 'react-i18next'
import { positionLabel } from './fretText'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import './tabscore.css'

type ScoreProps = {
  steps: number[][][]
  active: number
  onSelect: (index: number) => void
  division?: number
  // A joined pair occupies two consecutive grid slots, with one attack.
  joinedPairs?: boolean[]
  chords?: string[]
  bpm?: number
  barOffset?: number
  beats?: number
  compact?: boolean
}

type Vex = typeof import('vexflow/bravura')

export default function TabScore({
  steps,
  active,
  onSelect,
  division = 2,
  joinedPairs,
  chords,
  bpm,
  barOffset = 0,
  beats = 4,
  compact = false,
}: ScoreProps) {
  const { t } = useTranslation('instrument')
  const scroll = useRef<HTMLDivElement>(null)
  const [width, resize] = useState(0)
  const [left, setLeft] = useState(0)
  const [focused, setFocused] = useState(0)
  const [vf, setVex] = useState<Vex>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    import('vexflow/bravura')
      .then(async (library) => {
        library.VexFlow.setTextFonts(getComputedStyle(document.documentElement).fontFamily)
        await document.fonts.ready
        if (alive) setVex(library)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    const observer = new ResizeObserver(([entry]) => resize(Math.floor(entry.contentRect.width)))
    observer.observe(scroll.current!)
    return () => {
      alive = false
      observer.disconnect()
    }
  }, [])

  const slots = beats * division
  const bars = Math.ceil(steps.length / slots)
  const narrow = compact || width < 660
  // Only the horizontal note spacing follows the available width.
  const gap = compact ? 14 : 16
  const head = (compact ? 32 : 40) + (division % 3 === 0 ? 15 : 0)
  const height = head + 5 * gap + (compact ? 44 : 48)
  const minWidth = Math.min(slots, steps.length) * (narrow ? 30 : 36) + (narrow ? 52 : 80)
  const visible = compact
    ? Math.max(1, Math.min(bars, Math.floor(width / minWidth)))
    : bars > 1 && width >= Math.max(840, 2 * minWidth)
      ? 2
      : 1
  const barWidth = Math.max(width / visible, minWidth)
  const first = Math.max(0, Math.min(left, bars - 1) - 1)
  const end = Math.min(bars, first + visible + 3)
  const entry =
    focused >= first * slots && focused < Math.min(end * slots, steps.length)
      ? focused - (joinedPairs?.[Math.floor(focused / 2)] ? focused % 2 : 0)
      : first * slots
  const playing = active >= 0 && active < steps.length

  // Limit engraving to a few nearby measures even for a long imported track.
  const measures = []
  const positions: number[] = []
  for (let bar = first; bar < end; bar++) {
    const start = bar * slots
    const group = steps.slice(start, start + slots)
    const joined = joinedPairs?.slice(start / 2, (start + slots) / 2)
    const count = bars === 1 ? group.length : slots
    const inset = bar === 0 ? Math.max(42, barWidth * 0.17) : barWidth * 0.025
    const beamGroup = Math.max(1, division)
    const groupWidth = ((barWidth - inset - 9) / count) * beamGroup
    const x = group.map(
      (_, i) =>
        inset + groupWidth * (Math.floor(i / beamGroup) + 0.07 + (0.86 * ((i % beamGroup) + 0.5)) / beamGroup)
    )
    joined?.forEach((full, j) => {
      if (full) x[j * 2] = x[j * 2 + 1] = (x[j * 2] + x[j * 2 + 1]) / 2
    })
    positions.push(...x.map((value) => value + bar * barWidth))
    measures.push(
      <div key={bar} className="ft-measure" style={{ left: bar * barWidth, width: barWidth }}>
        {bar === 0 && (
          <div className="ft-meter">
            {bpm !== undefined && (
              <span>
                {vf ? (
                  <>
                    <i>{vf.VexFlow.Glyphs.metNoteQuarterUp}</i> = {bpm}
                  </>
                ) : (
                  bpm + ' BPM'
                )}
              </span>
            )}
            <span>{beats}/4</span>
          </div>
        )}
        {chords?.[bar] && (
          <strong
            className="ft-chord"
            style={{ left: bar === 0 ? Math.max(x[0] - 5, narrow ? 115 : 128) : x[0] - 5 }}
          >
            {chords[bar]}
          </strong>
        )}
        {vf ? (
          <Notation
            vf={vf}
            group={group}
            joined={joined}
            x={x}
            width={barWidth}
            gap={gap}
            height={height}
            head={head}
            start={start}
            division={division}
            final={bar === bars - 1}
          />
        ) : (
          <div className="ft-preview" aria-hidden style={{ top: head, fontSize: gap - 1 }}>
            {['e', 'B', 'G', 'D', 'A', 'E'].map((name, s) => (
              <div key={name} style={{ top: s * gap }}>
                {bar === 0 && <b>{name}</b>}
                {group.map((notes, i) => {
                  const note = notes.find(([line]) => line === s + 1)
                  return (
                    note && (
                      <span key={i} className={active === start + i ? 'current' : ''} style={{ left: x[i] }}>
                        {note[1]}
                      </span>
                    )
                  )
                })}
              </div>
            ))}
            {failed && bar === 0 && <small style={{ top: 6 * gap }}>{t('rhythmError')}</small>}
          </div>
        )}
        {group.map((notes, i) => {
          const pair = joined?.[Math.floor(i / 2)]
          if (pair && i % 2) return null
          const index = start + i
          const after = i + (pair ? 2 : 1)
          const noteNames = notes.map(([s, f]) => positionLabel(s, f)).join(t('separator')) || t('rest')
          const from = i === 0 ? inset : (x[i - 1] + x[i]) / 2
          const to =
            after === count
              ? barWidth
              : x[after] === undefined
                ? x[i] + groupWidth / (2 * beamGroup)
                : (x[i] + x[after]) / 2
          return (
            <button
              key={index}
              type="button"
              className="ft-hit"
              tabIndex={index === entry ? 0 : -1}
              onFocus={() => setFocused(index)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                const cells = Array.from(scroll.current!.querySelectorAll<HTMLButtonElement>('.ft-hit'))
                const next = cells[cells.indexOf(e.currentTarget) + (e.key === 'ArrowRight' ? 1 : -1)]
                next?.focus()
              }}
              aria-label={
                t('cell', { bar: barOffset + bar + 1, cell: i + 1, notes: noteNames }) +
                (pair ? t(division === 1 ? 'twoBeats' : 'oneBeat') : '')
              }
              aria-current={index === active ? 'step' : undefined}
              onClick={() => onSelect(index)}
              style={{ left: from, width: to - from, top: head - gap * 0.6 }}
            />
          )
        })}
      </div>
    )
  }

  const cursor = positions[active - first * slots]
  useLayoutEffect(() => {
    const viewport = scroll.current!
    if (!playing || !width) return
    const bar = Math.floor(active / slots)
    if (
      cursor === undefined ||
      cursor < viewport.scrollLeft + 12 ||
      cursor > viewport.scrollLeft + width - 12
    ) {
      viewport.scrollLeft = width >= barWidth || cursor === undefined ? bar * barWidth : cursor - width * 0.35
      setLeft(Math.floor(viewport.scrollLeft / barWidth))
    }
  }, [active, playing, width, barWidth, cursor, slots, vf])
  useLayoutEffect(() => {
    if (!playing) return
    const mark = scroll.current?.querySelector('[data-ft-step="' + active + '"]')
    mark?.classList.add('ft-lit')
    return () => mark?.classList.remove('ft-lit')
  })

  return (
    <div
      ref={scroll}
      className={'ft-score' + (narrow ? ' ft-small' : '') + (compact ? ' ft-compact' : '')}
      style={{ height }}
      onScroll={(e) => setLeft(Math.floor(e.currentTarget.scrollLeft / barWidth))}
    >
      {width > 0 && (
        <div className="ft-strip" style={{ width: bars * barWidth }}>
          {playing && cursor !== undefined && (
            <span className="ft-cursor" style={{ transform: 'translateX(' + cursor + 'px)' }} />
          )}
          {measures}
        </div>
      )}
    </div>
  )
}

type Bar = {
  vf: Vex
  group: number[][][]
  joined?: boolean[]
  x: number[]
  width: number
  gap: number
  height: number
  head: number
  start: number
  division: number
  final: boolean
}

// Playback advances independently of the SVG. Only edits or geometry changes re-engrave a bar.
const Notation = memo(
  function Notation(props: Bar) {
    const root = useRef<HTMLDivElement>(null)
    useLayoutEffect(() => {
      const host = root.current!
      engrave(host, props)
      return () => host.replaceChildren()
    }, [props])
    return <div className="ft-engraving" ref={root} aria-hidden />
  },
  (a, b) =>
    a.width === b.width &&
    a.height === b.height &&
    a.start === b.start &&
    a.final === b.final &&
    a.gap === b.gap &&
    a.head === b.head &&
    a.division === b.division &&
    a.joined?.join() === b.joined?.join() &&
    a.x[0] === b.x[0] &&
    a.group.length === b.group.length &&
    a.group.every(
      (group, i) =>
        group === b.group[i] ||
        (group.length === b.group[i].length &&
          group.every(([s, f], k) => b.group[i][k][0] === s && b.group[i][k][1] === f))
    )
)

function engrave(
  host: HTMLDivElement,
  { vf, group, joined, x, width, gap, height, head, start, division, final }: Bar
) {
  const renderer = new vf.Renderer(host, vf.Renderer.Backends.SVG)
  renderer.resize(width, height)
  const ctx = renderer.getContext()
  const ink = '#f5f5f3'
  ctx.setDefaultStyle({ fillStyle: ink, strokeStyle: ink })
  ctx.setFillStyle(ink).setStrokeStyle(ink).setBackgroundFillStyle('transparent')
  const stave = new vf.TabStave(0, head, width - (final ? 4 : 1), {
    spacingBetweenLinesPx: gap,
    spaceAboveStaffLn: 0,
  })
  stave.setBegBarType(vf.BarlineType.NONE)
  stave.setEndBarType(final ? vf.BarlineType.DOUBLE : vf.BarlineType.SINGLE)
  if (!start) stave.addClef('tab')
  stave.setStyle({ strokeStyle: '#bababc', fillStyle: ink, lineWidth: 1 }).setContext(ctx).drawWithStyle()

  const notes = group.map((positions, i) => {
    const pair = joined?.[Math.floor(i / 2)]
    if (pair && i % 2) return null
    const units = pair ? division / 2 : division
    const duration = units === 0.5 ? 'h' : units === 1 ? 'q' : units <= 3 ? '8' : '16'
    const note = positions.length
      ? new vf.TabNote(
          {
            positions: positions.map(([str, fret]) => ({ str, fret })),
            duration,
            stemDirection: vf.Stem.DOWN,
          },
          true
        ).setFontSize(gap + 1 + 'px')
      : new vf.StaveNote({ keys: ['b/4'], duration: duration + 'r', restLine: 2.5 })
    note.setStave(stave)
    const tick = new vf.TickContext()
    tick.addTickable(note).preFormat()
    tick.setX(x[i] - note.getAbsoluteX() - note.getGlyphWidth() / 2)
    return note
  })
  const beams = []
  const tuplets = []
  for (let i = 0; division > 1 && i < notes.length; i += division) {
    const beat = notes.slice(i, i + division).filter((note) => note !== null)
    // Split a beam at each rest, preserving the original subdivision across silence.
    let run: typeof beat = []
    for (let j = 0; j <= beat.length; j++) {
      if (j < beat.length && !beat[j].isRest()) run.push(beat[j])
      else {
        if (run.length > 1) {
          const beam = new vf.Beam(run, false)
          beam.renderOptions.beamWidth = gap < 18 ? 3 : 4
          beams.push(beam)
        }
        run = []
      }
    }
    if (division === 3 || division === 6)
      tuplets.push(
        new vf.Tuplet(beat, {
          numNotes: division,
          notesOccupied: (division * 2) / 3,
          ratioed: false,
        })
      )
  }

  notes.forEach((note, i) => {
    if (!note) return
    if (!note.isRest() && (note.hasBeam() || division <= 1 || joined?.[Math.floor(i / 2)])) {
      note.checkStem().setExtension(Math.round(gap * (division === 0.5 ? 0.65 : 1.2)) - vf.Stem.HEIGHT)
    }
    const group = ctx.openGroup('ft-step')
    group.setAttribute('data-ft-step', String(start + i))
    note.setContext(ctx).drawWithStyle()
    ctx.closeGroup()
  })
  for (const beam of beams) beam.setContext(ctx).drawWithStyle()
  for (const tuplet of tuplets) tuplet.setContext(ctx).drawWithStyle()
}
