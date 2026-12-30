import { useMemo, useState } from 'react'
import { analyze, arrange, keys } from '../harmonize'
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
    enabled: enabled && melody.attacks > 0,
    setEnabled(value: boolean) {
      restore({ ...preferences, enabled: value })
    },
    melody,
    steps,
    key: keys[keyIndex],
    tonality,
    chooseKey(id: number) {
      // arrange skips out-of-key chords. Switching back restores those choices.
      restore({ ...preferences, tonality: id })
    },
    pins,
    replace(bar: number, name?: string) {
      const next = { ...pins }
      if (name) next[bar] = name
      else delete next[bar]
      restore({ ...preferences, enabled: !!name || enabled, pins: next })
    },
    reset() {
      restore(initial)
    },
  }
}
export type HarmonyModel = ReturnType<typeof useHarmony>
export type Chord = (typeof keys)[number]['chords'][number]
