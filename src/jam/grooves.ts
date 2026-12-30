import { audio } from '../audio'
import { strum, spell, scales } from '../music'

export const grooves = [
  {
    title: 'minorGroove',
    scale: 0,
    root: 9,
    bpm: 72,
    pattern: [
      [0, 9],
      [5, 9],
      [7, 9],
      [0, 9],
    ],
    tip: 'minorGrooveTip',
  },
  {
    title: 'brightPop',
    scale: 2,
    root: 0,
    bpm: 92,
    pattern: [
      [0, 8],
      [7, 8],
      [9, 9],
      [5, 8],
    ],
    tip: 'brightPopTip',
  },
  {
    title: 'bluesSwing',
    scale: 4,
    root: 4,
    bpm: 86,
    pattern: [
      [0, 10],
      [5, 10],
      [0, 10],
      [7, 10],
    ],
    tip: 'bluesSwingTip',
  },
  {
    title: 'slowAcoustic',
    scale: 2,
    root: 7,
    bpm: 66,
    pattern: [
      [0, 8],
      [5, 8],
      [7, 10],
      [0, 8],
    ],
    tip: 'slowAcousticTip',
  },
]
export const lessons: Record<number, (typeof grooves)[number]> = {
  14: {
    ...grooves[0],
    title: 'lessonTrack',
    pattern: Array(4).fill([0, 9]),
    tip: 'rhythms',
  },
  15: {
    ...grooves[0],
    title: 'lessonTrack',
    bpm: 68,
    scale: 3,
    pattern: [
      [3, 8],
      [0, 9],
      [3, 8],
      [0, 9],
    ],
    tip: 'endings',
  },
  20: {
    ...grooves[0],
    title: 'lessonTrack',
    bpm: 78,
    pattern: Array(4).fill([0, 9]),
    tip: 'answer',
  },
  21: {
    ...grooves[0],
    title: 'lessonTrack',
    scale: 3,
    pattern: [
      [0, 9],
      [5, 9],
      [0, 9],
      [5, 9],
    ],
    tip: 'stepsTip',
  },
}

const numerals: Record<number, string> = { 0: 'I', 3: '♭III', 5: 'IV', 7: 'V', 9: 'VI' }
export const roles: Record<number, string> = { 0: 'root', 3: 'third', 4: 'third', 7: 'fifth', 10: 'seventh' }
export function chordProgression(pattern: number[][], root: number) {
  return pattern.map(([offset, kind]) => {
    const key = (root + offset) % 12
    const low = key >= 4 ? key + 24 : key + 36
    const tonic = spell(root, offset)
    const label = tonic + (kind === 9 ? 'm' : kind === 10 ? '7' : '')
    const notes = scales[kind].steps.map((s) => low + 12 + s)
    const numeral = numerals[offset]
    const degree = kind === 9 ? numeral.toLowerCase() : kind === 10 ? numeral + '7' : numeral
    const tones = scales[kind].steps.map((i) => spell(key, i, tonic))
    return { key, low, label, notes, tones, degree, offset, kind }
  })
}

export function accompany(
  chord: ReturnType<typeof chordProgression>[number],
  preset: number,
  custom: boolean,
  mix: boolean[],
  tick: number,
  at: number,
  beat: number
) {
  const within = tick % 24
  const half = preset === 2 ? 4 : 3
  const b = Math.floor(within / 6)
  const part = within % 6
  if (mix[0]) {
    if (part === 0 || part === half) audio.drum('hat', at, part === 0 ? 0.48 : 0.3)
    if (part === 0) audio.drum(b % 2 ? 'snare' : 'kick', at, b % 2 ? 0.5 : 0.8)
    if (preset === 1 && within === 9) audio.drum('kick', at, 0.48)
  }
  if (mix[1] && part === 0 && (b % 2 === 0 || preset === 2))
    audio.bass(chord.low + (b % 2 === 1 ? 7 : 0), at, beat * (preset === 2 ? 0.82 : 1.52), 0.65)
  if (mix[2]) {
    if (preset === 3 && part === 0) {
      audio.note(chord.notes[b] ?? chord.notes[1], at, beat * 1.6, 0.52, undefined, 'acoustic')
    } else if (custom && preset === 0) {
      if (part === 0) strum(chord.notes, at, beat * 0.9, 0.36, 0.016, 'acoustic')
    } else if (preset !== 3 && (within === 0 || within === 12 || within === 6 + half || within === 18 + half))
      strum(
        within % 6 ? chord.notes.slice(1).reverse() : chord.notes,
        at,
        beat * (within % 6 ? 0.3 : 0.82),
        within % 6 ? 0.28 : 0.41,
        0.015,
        'acoustic'
      )
  }
}
