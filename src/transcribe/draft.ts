import type { HarmonyPreferences } from './useHarmony'
import type { Analysis } from '../analysis'
import type { Exercise } from './exercise'
export { strings as tuning } from '../music'
export const strings = ['e', 'B', 'G', 'D', 'A', 'E']
export const rates = [0.5, 0.65, 0.8, 1]
export const draftKey = 'guitar:transcribe:tab-v1'
export type Step = (number | null)[]
export type Reading = Analysis & { start: number; end: number }
export type Preview = Reading & { bpm: number; offset: number; easy: boolean; prior: HarmonyPreferences }
export type Origin = Pick<Preview, 'start' | 'end' | 'offset' | 'track' | 'easy'>
export type Draft = { steps: Step[]; bpm: number; quarters: boolean[]; origin?: Origin }
type Snapshot = Draft & { cursor: number; row: number; atEnd: boolean; harmony: HarmonyPreferences }
// The user's source and uncommitted edits survive hash navigation only.
// Keep the File, not decoded sample buffers or running analysis workers.
type Recording = { file: File; start: number; end: number }
type Pending = { reading: Preview | null; detected: Reading | null; harmony: HarmonyPreferences }
export const memory: { recording: Recording | null; draftOrigin?: Origin; pending: Pending | null } = {
  recording: null,
  pending: null,
}
export const undoStacks = new Map<string, Snapshot[]>()
export function emptyBar(): Step[] {
  return Array.from({ length: 8 }, () => strings.map(() => null))
}

export function readDraft(key: string, exercise?: Exercise) {
  const stride = exercise?.stride ?? 1
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      draft &&
      Number.isFinite(draft.bpm) &&
      draft.bpm >= 40 &&
      draft.bpm <= 200 &&
      Array.isArray(draft.steps) &&
      draft.steps.length &&
      (!exercise || draft.steps.length === exercise.groups.length) &&
      draft.steps.length % 8 === 0 &&
      draft.steps.every(
        (step: Step) =>
          Array.isArray(step) &&
          step.length === 6 &&
          step.every((fret) => fret === null || (Number.isInteger(fret) && fret >= 0 && fret <= 24))
      )
    ) {
      const steps: Step[] = draft.steps
      const saved = draft.harmony
      const harmony: HarmonyPreferences | undefined =
        saved &&
        typeof saved.enabled === 'boolean' &&
        Number.isInteger(saved.tonality) &&
        saved.tonality >= -1 &&
        saved.tonality < 24 &&
        saved.pins &&
        typeof saved.pins === 'object' &&
        !Array.isArray(saved.pins) &&
        Object.values(saved.pins).every((name) => typeof name === 'string')
          ? saved
          : undefined
      const cursor =
        Number.isInteger(draft.cursor) && draft.cursor >= 0 && draft.cursor < steps.length
          ? Number(draft.cursor)
          : 0
      const row =
        Number.isInteger(draft.row) && draft.row >= 0 && draft.row < strings.length ? Number(draft.row) : 0
      return {
        steps,
        quarters: Array.isArray(draft.quarters)
          ? Array.from(
              { length: steps.length / 2 },
              (_, i) =>
                draft.quarters[i] === true &&
                steps[2 * i].some((f) => f !== null) &&
                steps[2 * i + 1].every((f) => f === null)
            )
          : ([] as boolean[]),
        bpm: Number(draft.bpm),
        harmony,
        cursor,
        row,
        advance: draft.advance !== false,
        atEnd: draft.atEnd === true && cursor >= steps.length - stride && steps[cursor][row] !== null,
      }
    }
  } catch {
    // Local storage may be unavailable when the page is opened directly from disk.
  }
  return {
    steps:
      exercise?.groups.map((group) =>
        strings.map((_, s) => (exercise.echo && s === 1 ? (group[0]?.[1] ?? null) : null))
      ) ?? emptyBar(),
    quarters: [] as boolean[],
    bpm: exercise?.bpm ?? 80,
    harmony: undefined,
    cursor: 0,
    row: exercise ? exercise.groups[0][0][0] - 1 : 0,
    advance: !exercise?.groups.some((g) => g.length > 1),
    atEnd: false,
  }
}

export function autoBpm({ track, tempo }: Reading) {
  return track === 'vocals' && tempo.confident && tempo.bpm <= 100 ? tempo.bpm * 2 : tempo.bpm
}

export function timestamp(seconds: number) {
  const n = Math.round(seconds * 10)
  return `${Math.floor(n / 600)}:${String(Math.floor(n / 10) % 60).padStart(2, '0')}.${n % 10}`
}
