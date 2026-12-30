import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, Play, Square } from 'lucide-react'
import { useTransport, strings as tuning } from '../music'
import { wavePath } from '../audioWave'
import { audio, stringPCM } from '../audio'
import { basic } from './exercise'
export function SampleLoop({ begin }: { begin: () => void }) {
  const { t } = useTranslation('tab')
  const transport = useTransport()
  const [picked, pick] = useState(-1)
  const slot = 30 / basic.bpm
  const [slices] = useState(() => {
    const shapes = new Map<number, string>()
    return basic.groups.map(([[s, f]]) => {
      const midi = tuning[s - 1] + f
      if (!shapes.has(midi)) {
        const attack = stringPCM(midi, 'reference', s).subarray(0, Math.round(44100 * slot))
        shapes.set(midi, wavePath(attack, 16))
      }
      return { s, midi, path: shapes.get(midi) }
    })
  })
  const active = transport.playing ? transport.pos : picked
  const matches = slices.flatMap((slice, i) => (slice.midi === slices[active]?.midi ? [i + 1] : []))
  function play(i: number, at: number) {
    const { s, midi } = slices[i]
    audio.note(midi, at, slot, 0.9, s, 'reference')
  }
  return (
    <div className="tr-sampler">
      <div className="tr-head">
        <div>
          <h2>{t('findRepeat')}</h2>
          <small>{t('samplerDetails')}</small>
        </div>
        <button
          className="tr-action"
          onClick={() => {
            pick(-1)
            if (transport.playing) transport.stop()
            else transport.start(slices.length, slot, play)
          }}
        >
          {transport.playing ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
          {transport.playing ? t('stopPreview') : t('sample')}
        </button>
      </div>
      <div className="tr-slices">
        {slices.map((slice, i) => (
          <button
            key={i}
            className={matches.includes(i + 1) ? 'tr-unison' : undefined}
            aria-label={t('playSlot', { slot: i + 1 })}
            aria-pressed={active === i}
            onClick={() => {
              transport.stop()
              pick(i)
              audio.unlock()
              play(i, audio.now())
            }}
          >
            <svg aria-hidden viewBox="0 0 64 80" preserveAspectRatio="none">
              <path d={slice.path} stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
            </svg>
            {i + 1}
          </button>
        ))}
      </div>
      <div className="tr-head">
        <span role="status">
          {picked < 0 ? t('findHint') : t('findResult', { slots: matches.join(t('separator')) })}
        </span>
        <button className="tr-action tr-primary" onClick={begin}>
          {t('useSample')} <ChevronRight size={15} />
        </button>
      </div>
    </div>
  )
}
