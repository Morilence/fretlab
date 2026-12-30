import { spell, strings } from './music'

const major = [0, 2, 4, 5, 7, 9, 11]
const minor = [0, 2, 3, 5, 7, 8, 10]
const majorKeys = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const minorKeys = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']

export const keys = [majorKeys, minorKeys].flatMap((tonics, mode) =>
  tonics.map((tonic, root) => {
    const intervals = mode ? minor : major
    const pitches = intervals.map((step) => (root + step) % 12)
    const names = intervals.map((step) => spell(root, step, tonic))
    const chords = pitches.map((pitch, degree) => {
      const indexes = [degree, (degree + 2) % 7, (degree + 4) % 7]
      const notes = indexes.map((i) => pitches[i])
      const quality = (notes[2] - pitch + 12) % 12 === 6 ? '°' : (notes[1] - pitch + 12) % 12 === 3 ? 'm' : ''
      const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][degree]
      return {
        name: names[degree] + quality,
        degree: quality === '°' ? roman.toLowerCase() + '°' : quality ? roman.toLowerCase() : roman,
        tones: indexes.map((i) => names[i]),
        notes,
        voicing: shape(pitch, quality),
      }
    })
    return { label: tonic + (mode ? ' 小调' : ' 大调'), pitches, chords }
  })
)

// Prefer open shapes. The remaining chords use the lower of the E- and A-form positions.
function shape(root: number, quality: string) {
  const open: Record<string, number[]> = {
    '0': [-1, 3, 2, 0, 1, 0],
    '2': [-1, -1, 0, 2, 3, 2],
    '2m': [-1, -1, 0, 2, 3, 1],
    '7': [3, 2, 0, 0, 0, 3],
  }
  const e = (root + 8) % 12
  const a = (root + 3) % 12
  const form =
    e < a
      ? quality === '°'
        ? [0, 1, 2, 0, -1, -1]
        : [0, 2, 2, quality ? 0 : 1, 0, 0]
      : quality === '°'
        ? [-1, 0, 1, 2, 1, -1]
        : [-1, 0, 2, 2, quality ? 1 : 2, 0]
  const frets = open[root + quality] ?? form.map((f) => (f < 0 ? f : f + Math.min(e, a)))
  return frets.flatMap((f, index) => (f < 0 ? [] : [[6 - index, f]]))
}

type Measure = { weights: number[]; accents: Set<number>; total: number }

export function analyze(steps: number[][][], division: number, beats: number) {
  const slots = division * beats
  const histogram = Array<number>(12).fill(0)
  const bars: Measure[] = []
  let attacks = 0
  let first = -1,
    last = -1
  for (let i = 0; i < steps.length; i++) {
    const tick = i % slots
    if (tick === 0) bars.push({ weights: Array<number>(12).fill(0), accents: new Set(), total: 0 })
    if (!steps[i].length) continue
    attacks++
    const bar = bars[bars.length - 1]
    const weight = tick === 0 ? 4 : beats === 4 && tick === 2 * division ? 3 : tick % division === 0 ? 2 : 1
    for (const [string, fret] of steps[i]) {
      const note = (strings[string - 1] + fret) % 12
      // Normalize simultaneous notes so a strum doesn't outweigh an entire phrase.
      const contribution = weight / steps[i].length
      bar.weights[note] += contribution
      histogram[note] += contribution
      if (weight >= 3) bar.accents.add(note)
    }
    bar.total += weight
    // Guitar chords often double a fifth on top. The bass is the better tonal anchor.
    const bass = Math.min(...steps[i].map(([string, fret]) => strings[string - 1] + fret))
    if (first < 0) first = bass % 12
    last = bass % 12
  }
  const pitches = histogram.flatMap((value, i) => (value > 0 ? [i] : []))
  const total = histogram.reduce((a, b) => a + b, 0)
  const scores = keys.map(({ pitches }) => {
    const inside = pitches.reduce((sum, note) => sum + histogram[note], 0)
    const [root, , third, , fifth] = pitches
    const anchors = (first === root ? 0.7 : 0) + (last === root ? 1.4 : 0)
    return (
      3 * inside +
      histogram[root] +
      0.46 * histogram[third] +
      0.3 * histogram[fifth] +
      anchors * Math.min(4, total * 0.12)
    )
  })
  // A repeated pitch or a single strummed triad can suggest chords without establishing a key.
  return { bars, pitches, attacks, slots, estimate: scores.indexOf(Math.max(...scores)) }
}

// Score an entire phrase so that two equally good local choices can resolve differently.
export function arrange(bars: Measure[], key: number, pins: Record<number, string>) {
  const { chords } = keys[key]
  const result = Array<number>(bars.length).fill(-1)
  const previous: number[][] = []
  let scores: number[] = []
  for (let i = 0; i < bars.length; i++) {
    const { weights, total } = bars[i]
    if (!total) continue
    const choice = chords.findIndex((c) => c.name === pins[i])
    previous[i] = []
    scores = chords.map(({ notes, degree }, index) => {
      if (choice !== -1 && index !== choice) return -Infinity
      const matches = notes.reduce((sum, n) => sum + weights[n], 0)
      let score = (4 * matches + 0.48 * weights[notes[0]]) / total
      if (degree.endsWith('°')) score -= 0.56
      if (index === 0) score += 0.16 + (scores.length ? 0 : 0.4) + (bars[i + 1]?.total ? 0 : 0.5)
      if (!scores.length) return score
      let best = -Infinity
      scores.forEach((prior, from) => {
        const move = (index - from + 7) % 7
        const transition = move === 3 ? 0.42 : move === 5 ? 0.23 : move === 1 ? 0.13 : move === 0 ? -0.12 : 0
        if (prior + transition > best) {
          best = prior + transition
          previous[i][index] = from
        }
      })
      return score + best
    })
    if (!bars[i + 1]?.total) {
      let pick = scores.indexOf(Math.max(...scores))
      for (let j = i; j >= 0 && bars[j].total; j--) {
        result[j] = pick
        pick = previous[j][pick]
      }
      scores = []
    }
  }
  return result.map((i) => (i < 0 ? null : chords[i]))
}
