import { useTranslation } from 'react-i18next'
import { useLayoutEffect, useRef, useState } from 'react'
import { mountGuitar } from './guitarScene'
import type { GuitarKind } from './audio'
import { names, strings } from './music'
import { fretLabel } from './ui'
import { positionLabel } from './fretText'
import type { Spot } from './Board'
import './guitar3d.css'

type Props = {
  guitar: GuitarKind
  frets: number
  overview: boolean
  markers: (Spot & { label: string; root?: boolean })[]
  active: Spot[]
  target?: Spot
  onPick: (spot: Spot) => void
  onUnavailable: () => void
  playing?: boolean
  voicing?: number[]
  onNeck?: () => void
  attack?: number
}

export default function Guitar3D({
  guitar,
  frets,
  overview,
  markers,
  active,
  target,
  onPick,
  onUnavailable,
  playing,
  voicing,
  onNeck,
  attack,
}: Props) {
  const { t } = useTranslation('instrument')
  const whole = !!voicing && overview
  const [macro, focusBridge] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof mountGuitar>>(undefined)
  const fallback = useRef(onUnavailable)
  const gestures = useRef(new Map<number, number>())
  const selected = new Set(active.map((p) => p.f * 6 + p.s))
  const highlighted = new Map(markers.map((p) => [p.f * 6 + p.s, p]))
  const fretsList = Array.from({ length: frets + 1 }, (_, i) => i)
  const [cursor, setCursor] = useState(0)
  const string = cursor % 6
  const bass = voicing ? 5 - voicing.findIndex((f) => f >= 0) : 5
  const chord = active.map((p) => p.f * 6 + p.s).join(',')
  useLayoutEffect(() => {
    fallback.current = onUnavailable
  }, [onUnavailable])
  useLayoutEffect(() => {
    const host = stage.current!
    const canvas = host.querySelector('canvas')!
    const unsupported = () => fallback.current()
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!gl) {
      unsupported()
      return
    }
    canvas.addEventListener('webglcontextlost', unsupported)
    const scene = mountGuitar(host, canvas, gl, frets, overview, guitar)
    view.current = scene
    return () => {
      canvas.removeEventListener('webglcontextlost', unsupported)
      view.current = undefined
      scene.dispose()
    }
  }, [frets, guitar])
  useLayoutEffect(() => {
    view.current?.zoom(overview, macro)
  }, [overview, macro, frets, guitar])
  useLayoutEffect(() => {
    view.current?.highlight(active, !!playing, target?.f)
  }, [chord, playing, frets, guitar, target?.f, attack])
  function play(index: number) {
    const pos = { s: index % 6, f: Math.floor(index / 6) }
    view.current?.strike(pos.s, pos.f)
    onPick(pos)
  }
  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const target = (e.target as Element).closest<HTMLElement>('button[data-spot]')
    if (!target) return
    const index = Number(target.dataset.spot)
    gestures.current.set(e.pointerId, index)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.pointerType !== 'touch') play(index)
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const prev = gestures.current.get(e.pointerId)
    if (prev === undefined) return
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('button[data-spot]')
    if (!target || !e.currentTarget.contains(target)) return
    const next = Number(target.dataset.spot)
    if (prev === next || prev === -next - 1) return
    if (e.pointerType === 'touch' && prev >= 0) play(prev)
    gestures.current.set(e.pointerId, -next - 1)
    if (whole && voicing) {
      const from = (prev < 0 ? -prev - 1 : prev) % 6
      const to = next % 6
      const inc = Math.sign(to - from)
      for (let s = from + inc; s !== to; s += inc) {
        if (voicing[5 - s] >= 0) play(voicing[5 - s] * 6 + s)
      }
    }
    play(next)
  }
  function up(e: React.PointerEvent<HTMLDivElement>) {
    const prev = gestures.current.get(e.pointerId)
    if (prev !== undefined && prev >= 0 && e.pointerType === 'touch') play(prev)
    gestures.current.delete(e.pointerId)
  }
  return (
    <div className="g3-scroll">
      <div
        ref={stage}
        className="g3-view"
        data-overview={overview || undefined}
        data-instrument={whole || undefined}
        data-macro={macro || undefined}
        role="group"
        aria-label={t('playable')}
        onKeyDown={(e) => {
          const current = (e.target as HTMLElement).closest<HTMLElement>('[data-spot]')
          if (!current) return
          const index = Number(current.dataset.spot)
          const s = index % 6
          const f = Math.floor(index / 6)
          let next
          if (e.key === 'ArrowLeft') next = index - 6
          else if (e.key === 'ArrowRight') next = index + 6
          else if (e.key === 'ArrowUp') next = index - Number(s > 0)
          else if (e.key === 'ArrowDown') next = index + Number(s < 5)
          else if (e.key === 'Home') next = s
          else if (e.key === 'End') next = frets * 6 + s
          else return
          e.preventDefault()
          const target = whole
            ? e.currentTarget.querySelector<HTMLElement>(
                '.g3-pick[data-string="' + (next - f * 6) + '"][data-spot]'
              )
            : e.currentTarget.querySelector<HTMLElement>('.g3-spot[data-spot="' + next + '"]')
          if (target && target !== current) {
            target.focus()
          }
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={(e) => gestures.current.delete(e.pointerId)}
        onLostPointerCapture={(e) => gestures.current.delete(e.pointerId)}
      >
        <canvas aria-hidden title={overview ? t('rotate') : t('slide')} />
        {fretsList.map((f) =>
          strings.map((base, s) => {
            const index = f * 6 + s
            const marker = highlighted.get(index)
            const live = selected.has(index)
            const label = marker?.label ?? names[(base + f) % 12]
            return (
              <button
                key={index}
                type="button"
                data-spot={index}
                tabIndex={index === Math.min(cursor, frets * 6 + string) ? 0 : -1}
                onFocus={() => setCursor(index)}
                data-target={target?.s === s && target.f === f ? '' : undefined}
                className={
                  'g3-spot' +
                  (marker ? ' g3-mark' : '') +
                  (live ? ' g3-live' : '') +
                  (marker?.root ? ' g3-tonic' : '')
                }
                aria-label={positionLabel(s + 1, f) + ' ' + label}
                onClick={(e) => {
                  if (!e.detail) play(index)
                }}
              >
                <span>{!overview && fretLabel(label)}</span>
                {overview && (
                  <strong
                    className="g3-caption"
                    data-current={live && active.length === 1 ? '' : undefined}
                    style={{ bottom: `calc(${(s + 1) * 100}% + var(--space-3))` }}
                  >
                    {label}
                    <small>{positionLabel(s + 1, f)}</small>
                  </strong>
                )}
              </button>
            )
          })
        )}
        {voicing && (
          <div className="g3-plucking">
            <div className="g3-resonance" aria-hidden>
              {active.length > 0 && <i key={attack + ':' + chord} />}
            </div>
            {strings.map((midi, s) => {
              const f = voicing[5 - s]
              return (
                <button
                  key={s}
                  className="g3-pick"
                  type="button"
                  data-spot={f >= 0 ? f * 6 + s : undefined}
                  data-string={s}
                  data-bass={s === bass || undefined}
                  aria-label={
                    f >= 0
                      ? t('pluck', { string: s + 1, note: names[(midi + f) % 12] })
                      : t('skip', { string: s + 1 })
                  }
                  disabled={f < 0}
                  tabIndex={s === Math.min(string, bass) ? 0 : -1}
                  onFocus={() => setCursor(f * 6 + s)}
                  onClick={(e) => {
                    if (!e.detail) play(f * 6 + s)
                  }}
                >
                  <span>{f < 0 ? '×' : names[(midi + f) % 12]}</span>
                </button>
              )
            })}
            <div className="g3-neck" aria-hidden onClick={onNeck} />
            <button
              className="neck-pin"
              type="button"
              onClick={() => {
                focusBridge(false)
                onNeck?.()
              }}
            >
              <i />
              {t('fingering')}
            </button>
            <button className="sweep-pin" type="button" onClick={() => focusBridge(!macro)}>
              <i />
              {macro ? t('fullView') : t('closeup')}
            </button>
          </div>
        )}
        <div className="g3-scale" aria-hidden>
          {fretsList.map((f) => (
            <div key={f} className={active.some((p) => p.f === f) ? 'g3-fret-active' : ''}>
              {f || t('open')}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
