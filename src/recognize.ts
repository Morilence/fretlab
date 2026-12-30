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

export function suggestTab(
  notes: Detection[],
  bpm: number,
  length: number,
  offset = 0,
  melody = false,
  easy = false
) {
  const rate = bpm / 30
  const maxFret = easy ? 8 : 24
  const slots = Math.max(1, Math.ceil(length * rate - 0.05))
  const groups = Array.from({ length: slots }, () => new Map<number, Detection>())
  for (const note of notes) {
    const time = note.startTimeSeconds + offset
    if (time >= length || note.pitchMidi > strings[0] + maxFret) continue
    const group = groups[Math.min(slots - 1, Math.round(time * rate))]
    if (!group) continue
    if ((group.get(note.pitchMidi)?.amplitude ?? -1) < note.amplitude) group.set(note.pitchMidi, note)
  }
  const steps = Array.from({ length: Math.ceil(slots / 8) * 8 }, () => Array<number | null>(6).fill(null))
  if (melody) placeMelody(groups, steps, maxFret, rate, offset)
  else placeChords(groups, steps, maxFret)

  const review: number[] = []
  let count = 0
  let previous: { index: number; pitch: number; fret: number } | undefined
  steps.forEach((step, index) => {
    const voices = step.filter((f) => f !== null)
    count += voices.length
    if (!voices.length) return
    if (voices.length > 1) {
      previous = undefined
      return
    }
    const fret = voices[0]
    const pitch = strings[step.indexOf(fret)] + fret
    // A change to an open string doesn't force the fretting hand to move.
    if (
      previous &&
      index - previous.index < 4 &&
      (Math.abs(pitch - previous.pitch) >= 12 ||
        (fret && previous.fret && Math.abs(fret - previous.fret) >= 8))
    ) {
      review.push(index)
    }
    previous = { index, pitch, fret }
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
  return { steps, quarters, count, omitted: notes.length - count, review }
}

type Fingering = {
  index: number
  pitch: number
  string: number
  fret: number
  cost: number
  previous?: Fingering
}

function placeMelody(
  groups: Map<number, Detection>[],
  steps: (number | null)[][],
  maxFret: number,
  rate: number,
  offset: number
) {
  // Keep a path to each playable candidate. A weak overtone that would
  // force a leap out and back must compete with the surrounding phrase.
  let last: Fingering[] = []
  groups.forEach((group, index) => {
    if (!group.size) return
    const options: Fingering[] = []
    for (const note of group.values()) {
      const pitch = note.pitchMidi
      const attack = (note.startTimeSeconds + offset) * rate
      const fit =
        1.4 * (1 - note.amplitude) +
        0.4 * (1 - Math.min(1, note.durationSeconds * rate)) +
        0.3 * Math.abs(attack - index)
      for (let string = 0; string < strings.length; string++) {
        const fret = pitch - strings[string]
        if (fret < 0 || fret > maxFret) continue
        let previous: Fingering | undefined
        let best = Infinity
        for (const p of last) {
          const leap = Math.abs(pitch - p.pitch)
          const shift = fret && p.fret ? Math.abs(p.fret - fret) : 0
          // Allow small interval changes and a four-fret reach. A rest
          // gives the hand more time to travel to a different position.
          const motion =
            0.04 * leap +
            0.09 * Math.max(0, leap - 5) +
            0.1 * Math.abs(p.string - string) +
            0.03 * shift +
            0.1 * Math.max(0, shift - 4)
          const cost = p.cost + motion / Math.min(3, index - p.index)
          if (cost < best) {
            previous = p
            best = cost
          }
        }
        const cost = (previous ? best : 0) + fit + 0.025 * fret + 0.05 * Math.max(0, fret - 12)
        options.push({ index, pitch, string, fret, cost, previous })
      }
    }
    if (options.length) last = options
  })
  let pick: Fingering | undefined = last.sort((a, b) => a.cost - b.cost)[0]
  while (pick) {
    steps[pick.index][pick.string] = pick.fret
    pick = pick.previous
  }
}

function placeChords(groups: Map<number, Detection>[], steps: (number | null)[][], maxFret: number) {
  let position = 2
  groups.forEach((group, i) => {
    if (!group.size) return
    const notes = Array.from(group.values())
      .sort((a, b) => b.amplitude - a.amplitude)
      .slice(0, 6)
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
        if (fret < 0 || fret > maxFret) continue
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
  })
}
