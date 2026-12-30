import type { TFunction } from 'i18next'
import { pitch, spell } from '../music'
import type { Question } from './useEarSession'

export function fretDistance(t: TFunction, n: number) {
  return t(Math.abs(n) === 1 ? 'fret' : 'frets', { n: Math.abs(n) })
}
export function semitoneDistance(t: TFunction, n: number) {
  return t(Math.abs(n) === 1 ? 'semitone' : 'semitones', { n: Math.abs(n) })
}

export function feedback(
  t: TFunction,
  mode: number,
  q: Question,
  picked: number,
  typed: number[],
  i: number
) {
  if (mode === 3) {
    const delta = q.notes[i] - typed[i]
    return t(delta > 0 ? 'echoHigher' : 'echoLower', {
      start: pitch(typed[i]),
      end: pitch(q.notes[i]),
      distance: fretDistance(t, delta),
    })
  }
  if (mode === 2) {
    const third = spell(q.root % 12, q.notes[1] - q.root)
    const seventh = spell(q.root % 12, 10)
    const change = (picked === 1) !== (q.answer === 1)
    const focus = change
      ? t(picked === 1 ? 'raise' : 'lowerThird', {
          start: spell(q.root % 12, q.samples[picked][1] - q.root),
          third,
        })
      : t('rootDistance', { third, n: q.notes[1] - q.root })
    if (q.answer === 2) return focus + t('addSeventh', { seventh })
    if (picked === 2) return focus + t('noSeventh', { seventh })
    return focus
  }
  const delta = q.notes[1] - q.root
  const movement = delta
    ? t(delta > 0 ? 'moveUp' : 'moveDown', { distance: fretDistance(t, delta) })
    : t('hold')
  const fix = q.notes[1] - q.samples[picked][1]
  return (
    movement +
    (fix ? t(fix > 0 ? 'correctHigh' : 'correctLow', { distance: semitoneDistance(t, fix) }) : t('oneFret'))
  )
}
