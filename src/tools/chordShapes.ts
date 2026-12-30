import { names } from '../music'

// From low E to high E, each template holds frets, open-shape fingers
// and the fingers to use when moving the same shape up the neck.
export const templates = [
  { suffix: '', e: ['022100', '023100', '134211'], a: ['x02220', 'x01230', 'x12341'] },
  { suffix: 'm', e: ['022000', '023000', '134111'], a: ['x02210', 'x02310', 'x13421'] },
  { suffix: '7', e: ['020100', '020100', '131211'], a: ['x02020', 'x02030', 'x13141'] },
  { suffix: 'maj7', e: ['021100', '031200', '142311'], a: ['x02120', 'x02130', 'x13241'] },
  { suffix: 'm7', e: ['020000', '020000', '131111'], a: ['x02010', 'x02010', 'x13121'] },
]
const openShapes: Record<string, string[]> = {
  C: ['x32010', 'x32010'],
  C7: ['x32310', 'x32410'],
  Cmaj7: ['x32000', 'x32000'],
  D: ['xx0232', 'xx0132'],
  Dm: ['xx0231', 'xx0231'],
  D7: ['xx0212', 'xx0213'],
  Dmaj7: ['xx0222', 'xx0123'],
  Dm7: ['xx0211', 'xx0211'],
  Fmaj7: ['xx3210', 'xx3210'],
  G: ['320003', '210003'],
  G7: ['320001', '320001'],
  Gmaj7: ['320002', '320001'],
  B7: ['x21202', 'x21304'],
}

export function chordShapes(root: number, type: number) {
  const { suffix, e, a } = templates[type]
  const open = openShapes[names[root] + suffix]
  const patterns = [
    { pattern: e, start: (root + 8) % 12 },
    { pattern: a, start: (root + 3) % 12 },
  ]
  if (open) patterns.push({ pattern: open, start: 0 })
  return patterns
    .sort((x, y) => x.start - y.start)
    .map(({ pattern, start }) => ({
      frets: Array.from(pattern[0], (digit) => (digit === 'x' ? -1 : Number(digit) + start)),
      fingers: start ? pattern[2] : pattern[1],
      start,
    }))
}
