import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { timestamp } from './draft'
export function Waveform({
  wave,
  duration,
  time,
  start,
  end,
  locked,
  loop,
  seek,
  select,
}: {
  wave: string
  duration: number
  time: number
  start: number
  end: number
  locked: boolean
  loop: boolean
  seek: (time: number) => void
  select: (start: number, end: number) => void
}) {
  const { t } = useTranslation('tab')
  const drag = useRef<{ x: number; anchor: number; edge?: string } | null>(null)
  const [preview, setPreview] = useState<[number, number] | null>(null)
  const [left, right] = preview ?? [start, end]
  const selected = left > 0 || right < duration
  const minimum = Math.min(0.2, duration)

  function point(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.min(duration, Math.max(0, ((event.clientX - rect.left) / rect.width) * duration))
  }

  function range(edge: string | undefined, at: number, anchor: number): [number, number] {
    if (edge === 'left') return [Math.max(0, Math.min(at, end - minimum)), end]
    if (edge === 'right') return [start, Math.min(duration, Math.max(at, start + minimum))]
    const from = Math.min(at, anchor, duration - minimum)
    return [from, Math.max(from + minimum, at, anchor)]
  }

  return (
    <>
      <div
        className={'tr-wave' + (locked ? ' locked' : '')}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return
          const edge = (event.target as HTMLElement).dataset.edge
          drag.current = { x: event.clientX, anchor: point(event), edge }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const move = drag.current
          if (!move || locked || !event.isPrimary) return
          if (!move.edge && Math.abs(move.x - event.clientX) < 4) setPreview(null)
          else setPreview(range(move.edge, point(event), move.anchor))
        }}
        onPointerUp={(event) => {
          const move = drag.current
          if (!move || !event.isPrimary) return
          const at = point(event)
          if (locked || (!move.edge && Math.abs(move.x - event.clientX) < 4)) seek(at)
          else if (!move.edge || event.clientX !== move.x) select(...range(move.edge, at, move.anchor))
          drag.current = null
          setPreview(null)
        }}
        onLostPointerCapture={() => {
          drag.current = null
          setPreview(null)
        }}
      >
        <input
          type="range"
          aria-label={t('audioPosition')}
          aria-valuetext={timestamp(time)}
          min="0"
          max={duration}
          step="0.1"
          value={time}
          onChange={(e) => seek(e.target.valueAsNumber)}
        />
        {wave && (
          <svg viewBox="0 0 1040 80" preserveAspectRatio="none">
            <path d={wave} stroke="currentColor" strokeWidth="2.7" />
            <path
              d={wave}
              stroke="var(--lime)"
              strokeWidth="2.7"
              style={{ clipPath: 'inset(0 ' + (1 - time / duration) * 100 + '% 0 0)' }}
            />
          </svg>
        )}
        {selected && (
          <div
            className="tr-mark"
            style={{ left: (left / duration) * 100 + '%', right: (1 - right / duration) * 100 + '%' }}
          >
            {!locked &&
              ['left', 'right'].map((edge, i) => (
                <span
                  key={edge}
                  data-edge={edge}
                  role="slider"
                  tabIndex={0}
                  title={t('adjustHint')}
                  aria-label={i ? t('end') : t('start')}
                  aria-valuenow={i ? right : left}
                  aria-valuetext={timestamp(i ? right : left)}
                  aria-valuemin={i ? start + minimum : 0}
                  aria-valuemax={i ? duration : end - minimum}
                  onKeyDown={(event) => {
                    const delta = event.key === 'ArrowLeft' ? -0.1 : event.key === 'ArrowRight' ? 0.1 : 0
                    if (!delta) return
                    event.preventDefault()
                    select(...range(edge, (i ? end : start) + delta, 0))
                  }}
                />
              ))}
          </div>
        )}
        <div className="tr-playhead" style={{ left: (time / duration) * 100 + '%' }} />
      </div>
      <div className="tr-selection">
        {selected ? (
          <>
            <span>
              {timestamp(left)} – {timestamp(right)} · {t('duration', { time: timestamp(right - left) })}
            </span>
            {!locked && (
              <button className="tr-reset" onClick={() => select(0, duration)}>
                {t('resetRange')}
              </button>
            )}
          </>
        ) : (
          <span>{locked ? t('transcribingAll') : loop ? t('loopingAll') : t('waveHint')}</span>
        )}
      </div>
    </>
  )
}
