import { useTranslation } from 'react-i18next'
import { lessons } from '../Courses'
import { echoFrets, strumDelay, strings as tuning } from '../music'
import { stringPCM } from '../audio'
import { waveData } from '../audioWave'
import type { Step } from './draft'
export type Exercise = {
  echo?: string

  groups: number[][][]
  bpm: number
  stride: number

  lesson?: number
}

export const basic: Exercise = {
  groups: [0, 1, 0, 3, 1, 3, 3, 0].map((f) => [[2, f]]),
  bpm: 80,
  stride: 1,
}

export function dictation(lesson: number | undefined, echo: string | null): Exercise {
  if (
    lesson === undefined &&
    echo?.length === 4 &&
    [...echo].every((c) => echoFrets.includes(parseInt(c, 10)))
  ) {
    return {
      echo,
      groups: [...echo].flatMap((f) => [[[2, Number(f)]], []]),
      bpm: 95,
      stride: 2,
    }
  }
  if (lesson === undefined || lesson < 16 || lesson > 19) return basic
  const { demo } = lessons[lesson]
  // The course clock advances one column at a time. The TAB editor uses eighth notes.
  const stride = lesson === 16 ? 1 : 2
  const groups: number[][][] = Array.from(
    { length: Math.ceil((demo.steps.length * stride) / 8) * 8 },
    () => []
  )
  demo.steps.forEach((chord, i) => {
    groups[i * stride] = chord
  })
  return {
    groups,
    bpm: (demo.bpm * stride) / 2,
    stride,
    lesson,
  }
}

export function makeExercise(exercise: Exercise) {
  const rate = 44100
  const slot = (rate * 30) / exercise.bpm
  const size = Math.round(slot * exercise.groups.length) * 2
  const data = waveData(size, rate)
  const notes = new Map<string, Float32Array>()
  exercise.groups.forEach((group, i) => {
    if (!group.length) return
    const voices = group.map(([s, f]) => {
      const key = s + '-' + f
      if (!notes.has(key)) notes.set(key, stringPCM(tuning[s - 1] + f, 'reference', s))
      return notes.get(key)!
    })
    const start = Math.round(i * slot)
    const end = Math.round((i + exercise.stride) * slot)
    const gain = 32767 / Math.sqrt(voices.length)
    const spread = voices.length > 2 ? strumDelay * rate : 0
    for (let j = start; j < end; j++) {
      let sum = 0
      for (let v = 0; v < voices.length; v++) {
        const offset = j - start - Math.round(v * spread)
        if (offset >= 0) sum += voices[v][offset]
      }
      const fade = Math.min(1, (end - j) / 1800)
      data.setInt16(44 + j * 2, gain * Math.tanh(sum) * fade, true)
    }
  })
  return new File([data.buffer], 'exercise.wav', { type: 'audio/wav' })
}

export function comparePitches(exercise: Exercise, step: Step, i: number) {
  const expected = exercise.groups[i].map(([s, f]) => tuning[s - 1] + f).sort()
  const pitches = step.flatMap((fret, s) => (fret === null ? [] : [tuning[s] + fret])).sort()
  return { expected, pitches, same: expected.join() === pitches.join() }
}
// Keep exercise audio and draft keys stable when the learner switches languages.
export function useExerciseText(exercise?: Exercise) {
  const { t } = useTranslation('tab')
  if (!exercise) return { name: '', hint: '' }
  if (exercise.echo) return { name: t('echoName'), hint: t('echoHint') }
  const { lesson } = exercise
  if (lesson === undefined) return { name: t('basicName'), hint: t('basicHint') }
  const hintKeys = ['rhythmHint', 'melodyHint', 'chordHint', 'voicesHint']
  return {
    name: t('exerciseName', { number: lesson + 1, title: lessons[lesson].title }),
    hint: t(hintKeys[lesson - 16]),
  }
}
