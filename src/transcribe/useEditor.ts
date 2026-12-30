import { useEffect, useRef, useState } from 'react'
import { audio } from '../audio'
import { autoBpm, editTiming, emptyBar, memory, tuning, type Step, type Origin, type Reading } from './draft'
import { useTabPlayback } from './useTabPlayback'
import { useDraft } from './useDraft'
import type { Exercise } from './exercise'

export type SessionProps = {
  exercise?: Exercise
  importing?: boolean
  visible?: boolean
  course: boolean
  switchMode: () => void
}
export type Editor = ReturnType<typeof useEditor>

export function useEditor({ exercise, importing = false, visible = true, course, switchMode }: SessionProps) {
  const score = useDraft(exercise)
  const {
    practicing,
    stride,
    draft,
    setDraft,
    detected,
    setDetected,
    reading,
    setReading,
    setReviewPos,
    steps,
    bpm,
    reviewing,
    origin,
    cursor,
    setCursor,
    row,
    setRow,
    advance,
    atEnd,
    setAtEnd,
    history,
    setHistory,
    quarters,
    harmony,
    preferences,
  } = score
  const playback = useTabPlayback(score)
  const { stopAll, stopTab, current, setLoopBar } = playback
  const [shortcut, setShortcut] = useState<HTMLDivElement | null>(null)
  const [calibrating, setCalibrating] = useState(false)
  const [sourceOpen, setSourceOpen] = useState(
    () =>
      importing ||
      (!exercise?.echo &&
        !reading &&
        ((!practicing && !!memory.recording) || !draft.steps.some((step) => step.some((n) => n !== null))))
  )
  const [arranging, arrange] = useState(!!exercise?.echo)
  const [performing, setPerforming] = useState(!!exercise?.echo)
  const [record, setRecord] = useState(false)
  const [overwrite, setOverwrite] = useState(false)
  const [discard, setDiscard] = useState<(() => void) | null>(null)
  const source = useRef<HTMLElement>(null)
  const studio = useRef<HTMLElement>(null)
  const playView = reviewing || performing
  const echoPlayback = !!exercise?.echo && performing && !reviewing
  const [confirmClear, setConfirmClear] = useState(false)
  // Keep the hand-written score in view if recognition finishes while the learner is editing.
  useEffect(() => {
    if (visible && detected && sourceOpen) {
      review(detected)
      setDetected(null)
    }
  }, [detected, sourceOpen, visible])

  function showSource(open: boolean) {
    stopAll()
    setSourceOpen(open)
  }

  function changeSource(action: () => void) {
    if (!reviewing) {
      action()
      return
    }
    stopAll()
    setDiscard(() => action)
  }
  function review(result: Reading | null, apply = false) {
    stopAll()
    setConfirmClear(false)
    setOverwrite(false)
    setCalibrating(false)
    setRecord(false)
    if (!result) {
      if (reading && !apply) harmony.restore(reading.prior)
      setReading(null)
      return
    }
    showSource(false)
    setLoopBar(false)
    harmony.reset()
    const vocal = !exercise && result.track === 'vocals'
    const bpm = exercise?.bpm ?? autoBpm(result)
    const firstNote = Math.max(
      0,
      Math.floor(((result.notes[0].startTimeSeconds - result.tempo.offset) * bpm) / 30)
    )
    setReviewPos(exercise ? Math.floor((result.start * exercise.bpm) / 30) : vocal ? firstNote : 0)
    setReading({
      ...result,
      prior: preferences,
      bpm,
      offset: exercise ? 0 : result.tempo.offset,
      easy: false,
    })
    window.scrollTo(0, 0)
  }

  function align(nextBpm: number, offset: number) {
    if (!reading) return
    stopAll()
    const time = reading.offset + (current * 30) / bpm
    setReviewPos(Math.max(0, Math.round(((time - offset) * nextBpm) / 30)))
    setReading({ ...reading, bpm: nextBpm, offset })
  }

  function edit(
    next: Step[],
    position: number,
    end = false,
    tempo = bpm,
    lengths = quarters,
    link: Origin | null = next.length === draft.steps.length ? (draft.origin ?? null) : null,
    timing = editTiming(draft, next, lengths)
  ) {
    stopTab()
    setConfirmClear(false)
    setHistory((previous) => [...previous.slice(-29), { ...draft, cursor, row, atEnd, harmony: preferences }])
    setDraft({
      steps: next,
      bpm: tempo,
      quarters: exercise ? [] : lengths,
      origin: link ?? undefined,
      timing,
    })
    setCursor(position)
    setAtEnd(end)
  }

  function savePreview() {
    const position = origin && current ? current : steps.findIndex((step) => step.some((f) => f !== null))
    const alignment = origin && {
      start: origin.start,
      end: origin.end,
      offset: origin.offset,
      track: origin.track,
      easy: origin.easy,
    }
    edit(steps, position, false, bpm, quarters, alignment, score.timing)
    setRow(
      Math.max(
        0,
        steps[position].findIndex((f) => f !== null)
      )
    )
    setPerforming(false)
    review(null, true)
  }

  function chooseFret(fret: number | null, pickedString?: number) {
    const stringIndex = pickedString ?? row
    const move = advance && fret !== null
    const append = atEnd && move && !practicing
    const next = append ? [...steps, ...emptyBar()] : steps.slice()
    const index = append ? steps.length : cursor
    next[index] = next[index].slice()
    next[index][stringIndex] = fret
    setRow(stringIndex)
    const end = move && index + stride >= next.length
    const lengths = quarters.slice()
    if (index % 2 || next[index].every((f) => f === null)) lengths[Math.floor(index / 2)] = false
    edit(next, move && !end ? index + stride : index, end, bpm, lengths)
    if (fret !== null && pickedString === undefined) {
      audio.unlock()
      audio.pluck(tuning[stringIndex] + fret, stringIndex + 1)
    }
  }

  function undo() {
    const last = history[history.length - 1]
    if (!last) return
    stopTab()
    setHistory(history.slice(0, -1))
    setDraft({
      steps: last.steps,
      bpm: last.bpm,
      quarters: last.quarters,
      origin: last.origin,
      timing: last.timing,
    })
    harmony.restore(last.harmony)
    setCursor(last.cursor)
    setRow(last.row)
    setAtEnd(last.atEnd && advance)
    setConfirmClear(false)
  }
  return {
    score,
    playback,
    visible,
    course,
    switchMode,
    shortcut,
    setShortcut,
    calibrating,
    setCalibrating,
    sourceOpen,
    arranging,
    arrange,
    performing,
    setPerforming,
    record,
    setRecord,
    overwrite,
    setOverwrite,
    discard,
    setDiscard,
    source,
    studio,
    playView,
    echoPlayback,
    confirmClear,
    setConfirmClear,
    showSource,
    changeSource,
    review,
    align,
    edit,
    savePreview,
    chooseFret,
    undo,
  }
}
