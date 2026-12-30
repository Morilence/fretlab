export const topics = {
  degree: { lesson: 10, notes: [0, 2, 4, 5] },
  triad: { lesson: 8, notes: [0, 4, 7] },
  third: { lesson: 8, notes: [0, 3, 0, 4] },
  seventh: { lesson: 11, notes: [0, 4, 7, 10] },
  diminished: { lesson: 10, notes: [0, 3, 6] },
  blues: { lesson: 14, notes: [0, 5, 6, 7] },
  pentatonic: { lesson: 14, notes: [0, 3, 5, 7, 10, 12] },
  interval: { lesson: 6, notes: [0, 7, 2, 9] },
  beat: { lesson: 4, notes: [] },
  subdivision: { lesson: 5, notes: [] },
  tempo: { lesson: 4, notes: [] },
  tuning: { lesson: 0, notes: [0, 5, 10, 15, 19, 24] },
  key: { lesson: 13, notes: [0, 2, 4, 7, 12] },
  chordTone: { lesson: 21, notes: [0, 4, 7] },
  root: { lesson: 9, notes: [0, 4, 7, 12] },
  semitone: { lesson: 1, notes: [0, 1, 2] },
  octave: { lesson: 3, notes: [0, 12] },
} as const

export type TermProps = {
  topic: keyof typeof topics
  label?: string
  root?: number
  detail?: string
  pitches?: number[]
  onOpen?: () => void
  tonic?: string
  together?: boolean
  spelling?: string[]
}
