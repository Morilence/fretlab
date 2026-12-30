import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcw, Volume2 } from 'lucide-react'
import { names, strings } from './music'
import { audio } from './audio'
import { Term } from './Theory'
import './harmony.css'
import type { HarmonyModel } from './transcribe/useHarmony'
import { KeySelector } from './transcribe/KeySelector'
import { ChordDetails } from './transcribe/ChordDetails'

type Props = {
  model: HarmonyModel
  quarters: boolean[]
  active: number
  onSelect: (index: number) => void
  onStop: () => void
}

export default function Harmony({ model, quarters, active, onSelect, onStop }: Props) {
  const { t } = useTranslation('tab')
  const { melody, key, bars, steps, enabled } = model
  const sparse = melody.pitches.length < 3 || melody.attacks < 3
  const manual = model.tonality >= 0
  const comparing = sparse && !manual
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
  // Isolate the upper voice for comparison. Recommendations still consider the entire chord.
  const first = current * melody.slots
  const top = steps
    .slice(first, first + melody.slots)
    .map((group) => Math.max(-1, ...group.map(([s, f]) => strings[s - 1] + f)))
  const held = top.map((_, i) => i % 2 === 1 && quarters[(first + i - 1) / 2] && top[i - 1] >= 0)
  const cursor = active - first - (held[active - first] ? 1 : 0)
  const focus =
    top[cursor] >= 0 ? cursor : ([0, 4].find((i) => top[i] >= 0) ?? top.findIndex((midi) => midi >= 0))
  const note = top[focus] % 12
  const noteName = (n: number) => key.chords[key.pitches.indexOf(n)]?.tones[0] ?? names[n]
  const roles = [t('root'), t('third'), t('fifth')]
  const toneIndex = chord?.notes.indexOf(note) ?? -1
  const role = roles[toneIndex] ?? t('outside')
  function preview(choice: NonNullable<typeof chord>, index?: number) {
    onStop()
    onSelect(index === undefined ? active : first + index)
    audio.unlock()
    const at = audio.now() + 0.04
    choice.voicing.forEach(([s, f], i) =>
      audio.note(
        strings[s - 1] + f,
        at + i * 0.034,
        1.55,
        0.7 / Math.sqrt(choice.voicing.length),
        s,
        'acoustic'
      )
    )
    if (index !== undefined) audio.note(top[index], at + 0.23, 1.35, 0.86)
  }

  return (
    <section className="tr-panel tr-harmony">
      <div className="tr-head">
        <h2>{t('autoHarmony')}</h2>
        {!!melody.attacks && (
          <button
            className="tr-switch"
            title={t('backingHint')}
            aria-pressed={enabled}
            onClick={() => {
              onStop()
              model.setEnabled(!enabled)
            }}
          >
            {t('backing')}
            <i />
          </button>
        )}
      </div>
      {!melody.attacks ? (
        <div className="hm-empty">
          <p>{t('emptyHarmony')}</p>
          <Term topic="beat" label={t('strongBeats')} onOpen={onStop} />
        </div>
      ) : (
        <>
          <KeySelector model={model} comparing={comparing} onStop={onStop} noteName={noteName} />
          {bars.length > 1 && (
            <div className="hm-bars" aria-label={t('barChords')}>
              {bars.map((item, i) => (
                <button
                  key={i}
                  aria-current={current === i ? 'step' : undefined}
                  ref={i === current ? selected : null}
                  onClick={() => {
                    onStop()
                    onSelect(i * melody.slots)
                  }}
                  aria-label={t('barChord', { bar: i + 1, chord: item?.name ?? t('rest') })}
                >
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  <strong>{item?.name ?? '–'}</strong>
                </button>
              ))}
            </div>
          )}
          {chord ? (
            <>
              {top.filter((midi) => midi >= 0).length > 1 && (
                <div className="hm-steps">
                  {top.map((midi, i) => (
                    <button
                      key={i}
                      disabled={midi < 0}
                      className={held[i] ? 'hm-tie' : undefined}
                      title={held[i] ? t('sustain') : undefined}
                      aria-pressed={focus === i}
                      aria-label={
                        midi >= 0
                          ? t('listenChord', { slot: i + 1, note: noteName(midi % 12), chord: chord.name })
                          : t(held[i] ? 'slotHold' : 'slotRest', { slot: i + 1 })
                      }
                      onClick={() => preview(chord, i)}
                    >
                      <small>{i % 2 ? '&' : i / 2 + 1}</small>
                      {midi >= 0 ? noteName(midi % 12) : held[i] ? t('hold') : '–'}
                    </button>
                  ))}
                </div>
              )}
              <div className="hm-result">
                <p>
                  {(focus === 0 || focus === 4) && t('onAccent')}
                  <b>{noteName(note)}</b> {t('roleInChord', { chord: chord.name, role })}
                </p>
                <button className="tr-action" title={t('chordOnly')} onClick={() => preview(chord)}>
                  <Volume2 size={16} />
                  {t('hearChord', { chord: chord.name })}
                </button>
              </div>
              <div className="hm-lab">
                <div className="tr-head">
                  <strong>{enabled ? t('chooseChord') : t('chooseBacking')}</strong>
                  {model.pins[current] === chord.name && (
                    <button
                      className="hm-undo"
                      onClick={() => {
                        onStop()
                        model.replace(current)
                      }}
                    >
                      <RotateCcw size={13} />
                      {t('restoreChord')}
                    </button>
                  )}
                </div>
                <div className="hm-options">
                  {key.chords.map((candidate) => (
                    <button
                      key={candidate.name}
                      aria-label={t('chooseAndPlay', { chord: candidate.name })}
                      title={t('toneRole', {
                        note: noteName(note),
                        role: roles[candidate.notes.indexOf(note)] ?? t('outside'),
                        notes: candidate.tones.join(' '),
                      })}
                      aria-pressed={candidate === chord}
                      onClick={() => {
                        if (chord !== candidate) model.replace(current, candidate.name)
                        else if (!enabled) model.setEnabled(true)
                        preview(candidate, focus)
                      }}
                    >
                      {candidate.name}
                    </button>
                  ))}
                </div>
              </div>
              <ChordDetails
                model={model}
                comparing={comparing}
                chord={chord}
                current={current}
                note={note}
                noteName={noteName}
                onStop={onStop}
                roles={roles}
                toneIndex={toneIndex}
              />
            </>
          ) : (
            <p className="tr-hint">{t('restBar', { bar: current + 1 })}</p>
          )}
        </>
      )}
    </section>
  )
}
