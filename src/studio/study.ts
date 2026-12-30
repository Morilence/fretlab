import { names, scales, strings } from '../music'
export const isChord = (mode: number) => mode >= 8 && mode <= 12

export function makeStudy(root: number, mode: number) {
  const steps = scales[mode].steps
  const low = root >= 4 ? root + 36 : root + 48
  const chord = isChord(mode)
  const bass = low >= 45 ? 4 : 5
  const anchor = low - strings[5]
  const tonic = names[root]
  const label =
    mode === 13 ? '' : tonic + ['m', '', '', 'm', 'm', 'm', '7', 'm', '', 'm', '7', 'maj7', 'm7'][mode]
  let groups: number[][][]
  if (chord) {
    const shape = [0, 7, steps[3] ?? 12, steps[1] + 12].map((n, i) => [
      bass - i + 1,
      low + n - strings[bass - i],
    ])
    groups = [
      ...shape.map((n) => [n]),
      shape,
      [],
      shape,
      [],
      ...shape
        .slice()
        .reverse()
        .map((n) => [n]),
      shape,
      [],
      [],
      [],
    ]
  } else {
    // Pick a compact fingering, preferring one position across strings.
    const length = steps.length
    const up = Array.from({ length: mode === 13 ? 13 : 8 }, (_, i) => {
      const midi = low + steps[i % length] + 12 * Math.floor(i / length)
      const minFret = mode === 0 ? anchor : Math.max(0, anchor - 1)
      const line = strings.findIndex((v) => midi - v >= minFret)
      return [line + 1, midi - strings[line]]
    })
    const run = mode === 13 ? [...up, up[7], up[4], up[0]] : [...up, ...up.slice().reverse()]
    groups = run.map((n) => [n])
  }
  const positions = groups.flat().map(([s, f]) => ({ s: s - 1, f }))
  return {
    groups,
    positions,
    frets: Math.max(12, ...positions.map((p) => p.f)),
    chords: [label, label],
    chord,
  }
}
