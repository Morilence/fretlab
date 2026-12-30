import { useEffect, useMemo, useRef, useState } from 'react'
import { RotateCcw, Volume2 } from 'lucide-react'
import { analyze, arrange, keys } from './harmonize'
import { strings } from './music'
import { audio } from './audio'
import { Select } from './ui'
import './harmony.css'

export type HarmonyPreferences = { enabled: boolean; tonality: number; pins: Record<number, string> }

const initial: HarmonyPreferences = { enabled: false, tonality: -1, pins: {} }

export function useHarmony(steps: number[][][], division = 2, beats = 4, defaults = initial) {
  const [preferences, restore] = useState(defaults)
  const { enabled, tonality, pins } = preferences
  const melody = useMemo(() => analyze(steps, division, beats), [steps, division, beats])
  const keyIndex = tonality < 0 ? melody.estimate : tonality
  const arrangement = useMemo(() => {
    const bars = arrange(melody.bars, keyIndex, pins)
    return {
      bars,
      chords: bars.map((c) => c?.name ?? ''),
      voicings: bars.map((c) => c?.voicing ?? []),
    }
  }, [melody, keyIndex, pins])

  return {
    ...arrangement,
    preferences,
    restore,
    enabled: enabled && melody.count > 0,
    setEnabled(value: boolean) {
      restore({ ...preferences, enabled: value })
    },
    melody,
    key: keys[keyIndex],
    tonality,
    chooseKey(id: number) {
      restore({ enabled, tonality: id, pins: {} })
    },
    pins,
    replace(bar: number, name: string) {
      restore({ ...preferences, pins: { ...pins, [bar]: name } })
    },
    reset() {
      restore(initial)
    },
  }
}

type Props = {
  model: ReturnType<typeof useHarmony>
  active: number
  onSelect: (index: number) => void
  onStop: () => void
}

export default function Harmony({ model, active, onSelect, onStop }: Props) {
  const { melody, key, bars, enabled } = model
  const current = Math.max(0, Math.floor(active / melody.slots))
  const chord = bars[current]
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const button = selected.current
    const container = button?.parentElement
    if (!button || !container) return
    if (
      button.offsetLeft < container.scrollLeft ||
      button.offsetLeft + button.offsetWidth > container.scrollLeft + container.clientWidth
    ) {
      container.scrollLeft = button.offsetLeft - (container.clientWidth - button.offsetWidth) / 2
    }
  }, [current, bars.length])
  function preview(choice: typeof chord) {
    if (!choice) return
    onStop()
    onSelect(active)
    audio.unlock()
    const at = audio.now() + 0.04
    choice.voicing.forEach(([s, f], i) =>
      audio.note(strings[s - 1] + f, at + i * 0.034, 1.55, 0.7 / Math.sqrt(choice.voicing.length), s)
    )
  }
  const accents = chord?.tones.filter((_, i) => melody.bars[current].accents.has(chord.notes[i]))
  return (
    <section className="tr-panel tr-harmony">
      <div className="tr-head">
        <h2>
          <span>03</span>自动配和弦
        </h2>
        {!!melody.count && (
          <div className="tr-group">
            <Select
              label="伴奏调性"
              value={model.tonality + 1}
              options={['自动 · ' + keys[melody.estimate].label, ...keys.map((k) => k.label)]}
              onChange={(value) => {
                onStop()
                model.chooseKey(value - 1)
              }}
            />
            <button
              className="tr-switch"
              aria-pressed={enabled}
              onClick={() => {
                onStop()
                model.setEnabled(!enabled)
              }}
            >
              随谱伴奏
              <i />
            </button>
          </div>
        )}
      </div>
      {!melody.count ? (
        <p className="tr-hint">在谱上记下旋律，就能按小节推荐和弦并试听。</p>
      ) : (
        <>
          <p className="tr-hint">
            根据旋律推荐的伴奏可能与原曲不同。选中小节，点下方和弦替换并试听。开启「随谱伴奏」后，播放和导出的谱面都会带上和弦。
            {melody.count < 3 && model.tonality < 0 ? '音高种类较少，可手动选调。' : ''}
          </p>
          <div className="hm-bars" aria-label="逐小节伴奏">
            {bars.map((item, i) => (
              <button
                key={i}
                aria-current={current === i ? 'step' : undefined}
                ref={i === current ? selected : null}
                onClick={() => {
                  onStop()
                  onSelect(i * melody.slots)
                }}
                aria-label={'第 ' + (i + 1) + ' 小节，' + (item?.name ?? '休止')}
              >
                <small>{String(i + 1).padStart(2, '0')}</small>
                <strong>{item?.name ?? '–'}</strong>
                <span>{item?.degree ?? '休止'}</span>
              </button>
            ))}
          </div>
          {chord ? (
            <div className="hm-detail">
              <div className="hm-tone">
                <button className="tr-action" onClick={() => preview(chord)}>
                  <Volume2 size={16} />
                  试听 {chord.name}
                </button>
                <span>
                  和弦音 <b>{chord.tones.join(' · ')}</b>
                  {accents?.length ? '，重拍落在 ' + accents.join('、') : ''}
                  <br />
                  伴奏指法（6 → 1 弦）{' '}
                  <b>
                    {[6, 5, 4, 3, 2, 1]
                      .map((s) => chord.voicing.find(([line]) => line === s)?.[1] ?? '×')
                      .join(' · ')}
                  </b>
                </span>
              </div>
              <div className="hm-options">
                <span>第 {current + 1} 小节</span>
                <div>
                  {key.chords.map((candidate) => (
                    <button
                      key={candidate.name}
                      aria-label={'换成 ' + candidate.name + ' 并试听'}
                      title={candidate.degree + ' 级 · ' + candidate.tones.join(' ')}
                      aria-pressed={candidate === chord}
                      onClick={() => {
                        if (chord !== candidate) model.replace(current, candidate.name)
                        preview(candidate)
                      }}
                    >
                      {candidate.name}
                    </button>
                  ))}
                </div>
                <button
                  className="hm-undo"
                  disabled={model.pins[current] !== chord.name}
                  onClick={() => {
                    onStop()
                    model.replace(current, '')
                  }}
                >
                  <RotateCcw size={14} />
                  恢复推荐
                </button>
              </div>
            </div>
          ) : (
            <p className="tr-hint">第 {current + 1} 小节没有音符，伴奏在这里休息。</p>
          )}
        </>
      )}
    </section>
  )
}
