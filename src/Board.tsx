import { lazy, Suspense, type CSSProperties, useContext, useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { audio } from './audio'
import { degrees, GuitarContext, names, scales, spell, strings, touchPractice } from './music'
import { fretLabel } from './ui'
import { positionLabel } from './fretText'
import './board.css'

const Guitar3D = lazy(() => import('./Guitar3D'))

export type Spot = { s: number; f: number }
type BoardProps = {
  root: number
  tonic?: string
  mode: number
  numbered?: boolean
  frets?: number
  active?: Spot[]
  target?: Spot
  onPick?: (p: Spot) => void
  hidden?: boolean
  targetString?: number
  follow?: boolean
  playing?: boolean
  overview?: boolean
  positions?: Spot[]
  voicing?: number[]
  onNeck?: () => void
  attack?: number
  flat?: boolean
  onUnavailable?: () => void
}

export function Board(props: BoardProps) {
  const { t } = useTranslation('board')
  const { root, mode, active = [], numbered, hidden, positions, overview = false, playing } = props
  const guitar = useContext(GuitarContext)
  const [unavailable, fallback] = useState(false)
  if (hidden || unavailable || props.flat) return <FlatBoard {...props} />
  const frets = Math.max(guitar === 'acoustic' ? 20 : 22, props.frets ?? 0, ...active.map((p) => p.f))
  const markers = strings.flatMap((base, s) =>
    Array.from({ length: frets + 1 }, (_, f) => {
      const interval = (base + f - root) % 12
      const note = names[(base + f) % 12]
      const included = scales[mode].steps.includes(interval)
      if (positions ? !positions.some((p) => p.s === s && p.f === f) : !included) return null
      return {
        s,
        f,
        label: numbered
          ? degrees[interval]
          : included && mode !== 13
            ? spell(root, interval, props.tonic)
            : note,
        root: interval === 0 && !(positions && mode === 13),
      }
    }).filter((m) => m !== null)
  )
  return (
    <div className="guitar-viewport">
      <Suspense
        fallback={
          <div className="instrument-loading">{props.voicing ? t('guitarLoading') : t('boardLoading')}</div>
        }
      >
        <Guitar3D
          {...{ guitar, frets, overview, markers, active, playing }}
          voicing={props.voicing}
          onNeck={props.onNeck}
          attack={props.attack}
          target={props.target}
          onPick={(spot) => {
            touchPractice()
            props.onPick?.(spot)
            audio.pluck(strings[spot.s] + spot.f, spot.s + 1)
          }}
          onUnavailable={() => {
            fallback(true)
            props.onUnavailable?.()
          }}
        />
      </Suspense>
    </div>
  )
}

function FlatBoard({
  root,
  tonic,
  mode,
  numbered,
  frets = 12,
  active,
  target,
  onPick,
  hidden,
  targetString,
  follow = false,
  positions,
}: BoardProps) {
  const { t } = useTranslation('board')
  const [hit, setHit] = useState<Spot>()
  const [cursor, moveCursor] = useState<Spot>(target ?? { s: 0, f: 0 })
  const timer = useRef(0)
  const pointer = useRef('')
  const scrollBox = useRef<HTMLDivElement>(null)
  const tracking = follow && active?.length ? active : follow && target ? [target] : []
  const high = Math.max(0, ...tracking.map((p) => p.f))
  const low = Math.min(...tracking.map((p) => p.f).filter(Boolean))
  useEffect(() => {
    const box = scrollBox.current
    if (!high || !box || box.clientWidth >= box.scrollWidth) return
    const nut = box.querySelector('.cell')!.getBoundingClientRect().width
    const width = (box.scrollWidth - nut) / frets
    const left = (low - 1) * width
    const right = high * width + nut
    if (left < box.scrollLeft || right > box.scrollLeft + box.clientWidth)
      box.scrollLeft = (left + right - box.clientWidth) / 2
  }, [low, high, frets])
  useEffect(() => () => clearTimeout(timer.current), [])
  const ticks = Array.from({ length: frets + 1 }, (_, i) => i)
  const play = (s: number, f: number) => {
    touchPractice()
    onPick?.({ s, f })
    audio.pluck(strings[s] + f, s + 1)
    setHit({ s, f })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setHit(undefined), 580)
  }
  return (
    <div className="board-scroll" ref={scrollBox}>
      <div
        className="board"
        role="group"
        aria-label={t('keys')}
        style={{ '--frets': frets, '--min': Math.max(380, frets * 50 + 60) + 'px' } as CSSProperties}
      >
        <div className="neck">
          <div className="wires">
            {ticks.map((f) => (
              <div key={f}>
                {[3, 5, 7, 9, 12, 15, 17].includes(f) && <i className={f === 12 ? 'double' : ''} />}
              </div>
            ))}
          </div>
          {strings.map((base, s) => (
            <div className={'string str' + s + (s === targetString ? ' target' : '')} key={s}>
              {ticks.map((f) => {
                const midi = base + f
                const diff = (midi - root + 12) % 12
                const lit =
                  !hidden &&
                  (positions
                    ? positions.some((p) => p.s === s && p.f === f)
                    : scales[mode].steps.includes(diff))
                const selected = active?.length
                  ? active.some((p) => p.s === s && p.f === f)
                  : hit?.s === s && hit.f === f
                const note =
                  lit && mode !== 13 && scales[mode].steps.includes(diff)
                    ? spell(root, diff, tonic)
                    : names[midi % 12]
                const text = numbered ? degrees[diff] : note
                return (
                  <button
                    key={f}
                    type="button"
                    data-spot={f * 6 + s}
                    tabIndex={cursor.s === s && Math.min(cursor.f, frets) === f ? 0 : -1}
                    onFocus={() => moveCursor({ s, f })}
                    onKeyDown={(e) => {
                      let next = f * 6 + s
                      if (e.key === 'ArrowRight') next += 6
                      else if (e.key === 'ArrowLeft') next -= 6
                      else if (e.key === 'ArrowUp') next -= Number(s > 0)
                      else if (e.key === 'ArrowDown') next += Number(s < 5)
                      else if (e.key === 'Home') next = s
                      else if (e.key === 'End') next = frets * 6 + s
                      else return
                      e.preventDefault()
                      scrollBox.current
                        ?.querySelector<HTMLButtonElement>('[data-spot="' + next + '"]')
                        ?.focus()
                    }}
                    data-target={target?.s === s && target.f === f ? '' : undefined}
                    className={
                      'cell' +
                      (lit ? ' lit' : '') +
                      (lit && diff === 0 && !(positions && mode === 13) ? ' root-note' : '') +
                      (selected ? ' hit' : '')
                    }
                    aria-label={positionLabel(s + 1, f) + (hidden ? '' : ' ' + note)}
                    onPointerDown={(e) => {
                      pointer.current = e.pointerType
                      if (e.button === 0 && e.pointerType !== 'touch') play(s, f)
                    }}
                    onClick={(e) => {
                      if (e.detail === 0 || pointer.current === 'touch') play(s, f)
                    }}
                  >
                    {f === 0 && <small>{s + 1}</small>}
                    <b>{fretLabel(hidden ? (selected || f === 0 ? names[midi % 12] : '') : text)}</b>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <div className="fret-label">
          {ticks.map((f) => (
            <span className={[3, 5, 7, 9, 12, 15, 17].includes(f) ? 'dot-num' : ''} key={f}>
              {f}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

export function BoardIcon() {
  return (
    <svg
      viewBox="0 0 26 26"
      fill="none"
      width="25"
      height="25"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <rect x="2" y="5" width="22" height="16" rx="3" />
      <path d="M2 10.3h22M2 15.7h22M9 5v16m8-16v16" />
      <circle cx="13" cy="13" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function Legend({ root }: { root: number }) {
  const { t } = useTranslation('board')
  return (
    <div className="legend">
      <span>
        <i />
        {t('root')} {names[root]}
      </span>
      <span>
        <i />
        {t('other')}
      </span>
    </div>
  )
}
