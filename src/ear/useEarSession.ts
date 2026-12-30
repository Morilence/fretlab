import { useState } from 'react'
import { audio } from '../audio'
import { echoFrets, scales, strings, strum, useSaved, useTransport } from '../music'

export const games = [
  ['direction', 'directionPrompt', 'directionTip', 6],
  ['interval', 'intervalPrompt', 'intervalTip', 6],
  ['chord', 'chordPrompt', 'chordTip', 8],
  ['echo', 'echoPrompt', 'echoTip', 17],
] as const
export const options = [
  ['lower', 'same', 'higher'],
  ['majorSecond', 'minorThird', 'majorThird', 'fifth'],
  ['major', 'minor', 'dominant'],
]
const distances = [2, 3, 4, 7]
const rand = (n: number) => Math.floor(Math.random() * n)

function question(mode: number) {
  const root = (mode === 0 ? 46 : 45) + rand(12)
  const answer = rand(options[mode]?.length || 1)
  const jump = 1 + rand(6)
  const samples =
    mode === 0
      ? [-jump, 0, jump].map((n) => [root, root + n])
      : mode === 1
        ? distances.map((n) => [root, root + n])
        : mode === 2
          ? scales.slice(8, 11).map((s) => s.steps.map((n) => n + root))
          : []
  const notes =
    mode === 3 ? Array.from({ length: 4 }, () => 59 + echoFrets[rand(echoFrets.length)]) : samples[answer]
  return { answer, root, samples, notes }
}

export type Question = ReturnType<typeof question>
type Playback = 'normal' | 'slow' | 'compare' | 'input' | number

export function fresh(mode: number, retry?: Question[]) {
  return {
    questions: retry ?? Array.from({ length: 5 }, () => question(mode)),
    review: !!retry,
    missed: [] as number[],
    round: 1,
    points: 0,
    streak: 0,
    heard: false,
    picked: -1,
    typed: [] as number[],
    firstTry: undefined as number[] | undefined,
    corrected: 0,
    complete: false,
  }
}

export function useEarSession(lesson: number | undefined, returnToEcho: boolean) {
  const [mode, setMode] = useSaved(
    'earMode',
    returnToEcho ? 3 : lesson === 6 ? 1 : 0,
    lesson === undefined && !returnToEcho
  )
  const [sessions, store] = useSaved<Record<number, ReturnType<typeof fresh>>>('earSessions', {})
  const [initial] = useState(() => games.map((_, i) => fresh(i)))
  const session = sessions[mode] ?? initial[mode]
  const { questions, round, points, streak, picked, typed, missed, review, heard } = session
  const { firstTry, corrected = 0 } = session
  const q = questions[round - 1]
  const last = round === questions.length
  const [best, saveBest] = useSaved('best', [0, 0, 0, 0])
  const [hint, showHint] = useState(false)
  const [playback, setPlayback] = useState<Playback>('normal')
  const transport = useTransport()
  function update(patch: Partial<typeof session>) {
    store((prev) => ({ ...prev, [mode]: { ...(prev[mode] ?? session), ...patch } }))
  }
  const echo = mode === 3
  const answered = picked >= 0
  const graded = answered ? round : round - 1
  const wrong = typed.findIndex((n, i) => n !== q.notes[i])
  const correct = echo ? wrong < 0 : picked === q.answer
  const retry = echo && answered && !correct
  const exampleRoot = (retry ? Math.min(typed[wrong], q.notes[wrong]) : q.notes[0]) % 12
  const game = games[mode]
  const comparing = transport.playing && playback === 'compare'
  const span = mode === 2 ? 1 : q.notes.length
  const mine = (comparing && transport.pos < span) || (transport.playing && playback === 'input')
  const option = mine ? picked : transport.playing && typeof playback === 'number' ? playback : q.answer
  const sounding = echo ? (mine ? typed : q.notes) : q.samples[option]
  const position = comparing ? transport.pos % span : transport.pos
  // Use one string for every alternative so the fret numbers remain comparable.
  const lowest = echo ? 59 : Math.min(...q.samples.flat())
  const string = strings.findIndex((midi) => midi <= lowest) + 1
  const normal = transport.playing && playback === 'normal'
  const slower = transport.playing && playback === 'slow'
  function listen(take: Playback = 'normal', target = q) {
    if (target === q && transport.playing && take === playback) return transport.stop()
    setPlayback(take)
    update({ heard: true })
    if (mode === 2 && take === 'slow') {
      transport.start(target.notes.length, 0.55, (i, at) => audio.note(target.notes[i], at, 1.2))
      return
    }
    const slow = take === 'slow'
    const answer = typeof take === 'number' ? target.samples[take] : target.notes
    const pickedNotes = echo ? typed : q.samples[picked]
    const count = take === 'compare' ? span * 2 : take === 'input' ? typed.length : span
    let beat = 0
    const interval = () => {
      if (mode === 2) return 1.85
      if (take === 'compare' && ++beat === span) return 1.05
      return slow ? 0.92 : 0.63
    }
    transport.start(count, interval, (i, at) => {
      const notes = take === 'input' || (take === 'compare' && i < span) ? pickedNotes : answer
      if (mode === 2) strum(notes, at, 1.3, 0.7, take === 'compare' ? 0.14 : 0.028)
      else audio.note(notes[i % span], at, slow ? 0.82 : 0.48, 0.86, echo ? 2 : undefined)
    })
  }
  function respond(i: number) {
    if (answered || !heard) return
    transport.stop()
    showHint(false)
    if (firstTry) {
      // Replaying a melody never changes its first score or removes it from the review queue.
      update({ picked: i, corrected: corrected + Number(correct) })
      return
    }
    const ok = echo ? correct : i === q.answer
    const total = points + Number(ok)
    update({
      picked: i,
      points: total,
      streak: ok ? streak + 1 : 0,
      missed: ok ? missed : [...missed, round - 1],
    })
    if (last && !review && total > best[mode]) saveBest(best.map((v, k) => (k === mode ? total : v)))
  }
  function changeMode(i: number) {
    if (mode === i) return
    transport.stop()
    setMode(i)
    showHint(false)
  }
  function next() {
    if (last) {
      transport.stop()
      update({ complete: true })
      return
    }
    showHint(false)
    update({ round: round + 1, picked: -1, typed: [], firstTry: undefined })
    listen('normal', questions[round])
  }
  return {
    mode,
    session,
    sessions,
    best,
    hint,
    showHint,
    q,
    last,
    transport,
    update,
    echo,
    answered,
    graded,
    wrong,
    correct,
    retry,
    exampleRoot,
    game,
    comparing,
    span,
    mine,
    option,
    sounding,
    position,
    string,
    normal,
    slower,
    listen,
    respond,
    changeMode,
    next,
  }
}

export type EarSession = ReturnType<typeof useEarSession>
