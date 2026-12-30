import { useEffect, useMemo, useState } from 'react'
import { useHarmony } from './useHarmony'
import { suggestTab } from '../recognize'
import { type Exercise, comparePitches } from './exercise'
import { draftKey, memory, undoStacks, readDraft, type Draft, type Preview, type Reading } from './draft'
export type Score = ReturnType<typeof useDraft>

export function useDraft(exercise?: Exercise) {
  const practicing = !!exercise
  const stride = exercise?.stride ?? 1
  const key = exercise?.echo
    ? draftKey + '-echo-' + exercise.echo
    : exercise
      ? draftKey + '-' + (exercise.lesson ?? 'basic')
      : draftKey
  const [initial] = useState(() => readDraft(key, exercise))
  const [draft, setDraft] = useState<Draft>(() => ({
    ...initial,
    origin: exercise ? undefined : memory.draftOrigin,
  }))
  const [detected, setDetected] = useState<Reading | null>(() =>
    exercise ? null : (memory.pending?.detected ?? null)
  )
  const [reading, setReading] = useState<Preview | null>(() =>
    exercise ? null : (memory.pending?.reading ?? null)
  )
  const [reviewPos, setReviewPos] = useState(0)
  const proposal = useMemo(
    () =>
      reading &&
      suggestTab(
        reading.notes,
        reading.bpm,
        exercise ? (exercise.groups.length * 30) / reading.bpm : reading.end - reading.start - reading.offset,
        exercise ? reading.start : -reading.offset,
        reading.track === 'vocals',
        reading.easy
      ),
    [reading, exercise]
  )
  const mismatch =
    exercise &&
    proposal &&
    reading?.start === 0 &&
    reading.end >= (exercise.groups.length * 30) / exercise.bpm - 0.01
      ? proposal.steps.findIndex((step, i) => !comparePitches(exercise, step, i).same)
      : -1
  const steps = proposal?.steps ?? draft.steps
  const bpm = reading?.bpm ?? draft.bpm
  const timing = proposal ? proposal.timing : draft.timing
  const reviewing = !!reading
  const origin = exercise ? undefined : (reading ?? draft.origin)
  const [saved, setSaved] = useState(true)
  const [cursor, setCursor] = useState(initial.cursor)
  const [row, setRow] = useState(initial.row)
  const [advance, setAdvance] = useState(initial.advance)
  const [atEnd, setAtEnd] = useState(initial.atEnd)
  const [history, setHistory] = useState(() => undoStacks.get(key) ?? [])
  const hasNotes = steps.some((step) => step.some((note) => note !== null))
  const dirty =
    (!practicing && draft.steps.length > 8) || draft.steps.some((step) => step.some((f) => f !== null))
  const tab = useMemo(
    () => steps.map((step) => step.flatMap((f, s) => (f === null ? [] : [[s + 1, f]]))),
    [steps]
  )
  // Lessons 18–20 use quarter notes on a half-beat editing grid. Keep any
  // extra offbeat the learner entered visible so it can still be corrected.
  const quarters = useMemo(() => {
    if (!exercise) return proposal?.quarters ?? draft.quarters
    if (stride === 1) return []
    return Array.from({ length: tab.length / 2 }, (_, i) => !tab[2 * i + 1].length)
  }, [exercise, stride, tab, proposal, draft.quarters])
  const harmony = useHarmony(
    tab,
    2,
    4,
    exercise ? initial.harmony : (memory.pending?.harmony ?? initial.harmony)
  )
  const preferences = reading?.prior ?? harmony.preferences
  useEffect(() => {
    if (!practicing)
      memory.pending = reading || detected ? { reading, detected, harmony: harmony.preferences } : null
  }, [practicing, reading, detected, harmony.preferences])

  useEffect(() => {
    if (history.length) undoStacks.set(key, history)
    else undoStacks.delete(key)
  }, [key, history])

  useEffect(() => {
    if (!practicing) memory.draftOrigin = draft.origin
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          steps: draft.steps,
          quarters: draft.quarters,
          timing: draft.timing,
          bpm: draft.bpm,
          cursor,
          row,
          advance,
          atEnd,
          harmony: preferences,
        })
      )
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [draft, cursor, row, advance, atEnd, key, preferences, practicing])
  return {
    exercise,
    practicing,
    stride,
    draft,
    setDraft,
    detected,
    setDetected,
    reading,
    setReading,
    reviewPos,
    setReviewPos,
    proposal,
    timing,
    mismatch,
    steps,
    bpm,
    reviewing,
    origin,
    saved,
    cursor,
    setCursor,
    row,
    setRow,
    advance,
    setAdvance,
    atEnd,
    setAtEnd,
    history,
    setHistory,
    hasNotes,
    dirty,
    tab,
    quarters,
    harmony,
    preferences,
  }
}
