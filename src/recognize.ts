import { strings } from './music'

// A pitch doesn't identify which string was used. Preserve the detected time
// until the player has chosen a tempo, so tempo changes can re-quantize.
export type Detection = {
  startTimeSeconds: number
  durationSeconds: number
  pitchMidi: number
  amplitude: number
}
export type RecognitionMessage =
  | { progress: number; phase?: string }
  | { notes: Detection[] }
  | { error: string }

export function estimateTempo(notes: Detection[], fallback: number) {
  const times = notes.map((n) => n.startTimeSeconds).sort((a, b) => a - b)
  const onset: number[] = []
  for (const time of times) {
    if (!onset.length || time - onset[onset.length - 1] >= 0.09) onset.push(time)
  }
  if (onset.length < 4) return fallback
  // Half and double tempo can fit the same onsets. Prefer the player's
  // chosen tempo if the grid errors are similar.
  let best = fallback
  let cost = Number.POSITIVE_INFINITY
  for (let bpm = 50; bpm <= 180; bpm++) {
    let error = 0
    for (const time of onset) {
      const cell = ((time - onset[0]) * bpm) / 30
      error += Math.abs(cell - Math.round(cell))
    }
    const score = error / onset.length + 0.08 * Math.abs(Math.log2(bpm / fallback))
    if (score < cost) {
      cost = score
      best = bpm
    }
  }
  return cost < 0.2 ? best : fallback
}

export function suggestTab(notes: Detection[], bpm: number, length: number, offset = 0, melody = false) {
  const slots = Math.max(1, Math.ceil((length * bpm) / 30 - 0.05))
  const groups = Array.from({ length: slots }, () => new Map<number, Detection>())
  for (const note of notes) {
    const index = Math.min(slots - 1, Math.round(((note.startTimeSeconds + offset) * bpm) / 30))
    if (!groups[index]) continue
    const group = groups[index]
    if ((group.get(note.pitchMidi)?.amplitude ?? -1) < note.amplitude) group.set(note.pitchMidi, note)
  }
  let position = 2
  let count = 0
  const steps = Array.from({ length: Math.ceil(slots / 8) * 8 }, () => Array<number | null>(6).fill(null))
  groups.forEach((group, i) => {
    if (!group.size) return
    // Stems can retain overtones. On the melody track a weaker partial
    // must not pull the fretting hand up the neck to play a second note.
    const notes = Array.from(group.values())
      .sort((a, b) => b.amplitude - a.amplitude)
      .slice(0, melody ? 1 : 6)
      .sort((a, b) => b.pitchMidi - a.pitchMidi)
    // Try compact fingerings from the highest note down. Reject string
    // collisions and avoid making the learner stretch over the whole neck.
    let bestCost = Number.POSITIVE_INFINITY
    let hand = position
    const step = steps[i].slice()
    function search(n: number, firstString: number, lo: number, hi: number, cost: number) {
      if (cost >= bestCost) return
      if (n === notes.length) {
        const center = hi ? (hi + lo) / 2 : position
        const score = cost + Math.abs(center - position) * 0.7 + Math.max(0, hi - lo) * 0.4
        if (score < bestCost) {
          bestCost = score
          steps[i] = step.slice()
          hand = center
        }
        return
      }
      const { pitchMidi: midi, amplitude: level } = notes[n]
      for (let s = firstString; s < 6; s++) {
        const fret = midi - strings[s]
        if (fret < 0 || fret > 24) continue
        const low = fret ? Math.min(lo, fret) : lo
        const high = Math.max(hi, fret)
        if (high - low > 4) continue
        step[s] = fret
        search(n + 1, s + 1, low, high, cost + 0.24 * fret)
        step[s] = null
      }
      search(n + 1, firstString, lo, hi, cost + 25 + level * 20)
    }
    search(0, 0, 25, 0, 0)
    position = hand
    count += steps[i].filter((f) => f !== null).length
  })
  // Quantize the played notes together. A new offbeat always takes precedence.
  const quarters = Array.from({ length: steps.length / 2 }, (_, beat) => {
    const i = beat * 2
    return (
      steps[i].some((f) => f !== null) &&
      steps[i + 1].every((f) => f === null) &&
      steps[i].every((f, s) => f === null || groups[i].get(strings[s] + f)!.durationSeconds >= 45 / bpm)
    )
  })
  return { steps, quarters, count, omitted: notes.length - count }
}
