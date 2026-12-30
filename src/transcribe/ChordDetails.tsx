import { useTranslation } from 'react-i18next'
import { ChevronDown } from 'lucide-react'
import { audio } from '../audio'
import { Term } from '../Theory'
import type { HarmonyModel, Chord } from './useHarmony'
type Props = {
  model: HarmonyModel
  comparing: boolean
  chord: Chord
  current: number
  note: number
  noteName: (n: number) => string
  onStop: () => void
  roles: string[]
  toneIndex: number
}
export function ChordDetails({
  model,
  comparing,
  chord,
  current,
  note,
  noteName,
  onStop,
  roles,
  toneIndex,
}: Props) {
  const { t } = useTranslation('tab')
  const { melody, key } = model
  const keyLabel = t(key.minor ? 'minorKey' : 'majorKey', { tonic: key.tonic })
  const scale = key.pitches.map((n) => 48 + n + (n < key.pitches[0] ? 12 : 0))
  const tones = chord.notes.map((n) => 48 + n + (n < chord.notes[0] ? 12 : 0))
  const degree = key.chords.indexOf(chord) + 1
  const diminished = chord.degree.endsWith('°')
  const quality = diminished ? t('diminished') : chord.name.endsWith('m') ? t('minor') : t('major')
  const alternatives = key.chords.filter((item) => item !== chord && !item.degree.endsWith('°'))
  const alternate = comparing
    ? (alternatives.find((item) => item.notes[toneIndex === 0 ? 1 : 0] === note) ??
      alternatives.find((item) => item.notes.includes(note)))
    : alternatives.find((item) => item.notes.includes(note) !== toneIndex >= 0)
  const accents = chord.tones.filter((_, i) => melody.bars[current].accents.has(chord.notes[i]))
  return (
    <details className="hm-details">
      <summary>
        {t('tonesFingering', { chord: chord.name })}
        <ChevronDown size={16} />
      </summary>
      <div className="hm-triad">
        {chord.tones.map((name, i) => (
          <button
            key={name}
            aria-label={t('hearRole', { chord: chord.name, role: roles[i], note: name })}
            aria-current={chord.notes[i] === note ? 'true' : undefined}
            onClick={() => {
              onStop()
              audio.note(tones[i], undefined, 1.4, 0.82, undefined, 'acoustic')
            }}
          >
            <strong>{name}</strong>
            <small>{roles[i]}</small>
          </button>
        ))}
      </div>
      <div className="hm-tone">
        {comparing ? (
          <Term
            topic="root"
            onOpen={onStop}
            root={chord.notes[0]}
            tonic={chord.tones[0]}
            pitches={tones}
            detail={t('rootHint', { chord: chord.name, root: chord.tones[0] })}
          />
        ) : (
          <Term
            topic="degree"
            label={t('degree', { symbol: chord.degree, number: degree })}
            root={key.pitches[0]}
            tonic={key.chords[0].tones[0]}
            pitches={scale.slice(0, degree)}
            onOpen={onStop}
            detail={t('degreeHint', {
              key: keyLabel,
              tonic: key.chords[0].tones[0],
              degree,
              root: chord.tones[0],
              tones: chord.tones.join(t('separator')),
            })}
          />
        )}
        <Term
          topic={diminished ? 'diminished' : 'triad'}
          label={quality}
          onOpen={onStop}
          root={chord.notes[0]}
          tonic={chord.tones[0]}
          pitches={tones}
          detail={
            t('triadHint', { chord: chord.name, tones: chord.tones.join(t('separator')) }) +
            (diminished
              ? t('dimHint')
              : t('thirdHint', { semitones: (chord.notes[1] - chord.notes[0] + 12) % 12 }))
          }
        />
      </div>
      <p className="hm-description">
        <Term
          topic="chordTone"
          onOpen={onStop}
          root={chord.notes[0]}
          tonic={chord.tones[0]}
          pitches={tones}
          detail={t('accentHint', {
            detail: accents?.length
              ? t('accentMatch', { notes: accents.join(t('separator')), chord: chord.name })
              : t('noAccent', { chord: chord.name }),
          })}
        />
        {accents?.length ? ' ' + t('accentNotes', { notes: accents.join(t('separator')) }) : ''}
        <br />
        {t('shape')}{' '}
        <b>
          {[6, 5, 4, 3, 2, 1].map((s) => chord.voicing.find(([line]) => line === s)?.[1] ?? '×').join(' · ')}
        </b>
      </p>
      <p className="hm-tip">
        {alternate
          ? t('alternative', {
              chord: alternate.name,
              note: noteName(note),
              role: roles[alternate.notes.indexOf(note)] ?? t('outside'),
            })
          : t('otherKey')}
      </p>
    </details>
  )
}
