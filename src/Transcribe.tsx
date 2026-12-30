import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import {
  AudioLines,
  Guitar,
  PencilLine,
  ScanLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Delete,
  Download,
  FileMusic,
  LockKeyhole,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  Square,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react'
import { audio, stringPCM } from './audio'
import { lessons } from './Courses'
import { echoFrets, strumDelay, useTransport } from './music'
import { Board } from './Board'
import { Modal, Select } from './ui'
import { Term } from './Theory'
import TabScore from './TabScore'
import AnalyzeAudio, { waveData, wavePath, type Audition } from './AnalyzeAudio'
import { tracks, type Track, type Analysis } from './analysis'
import Harmony, { useHarmony, type HarmonyPreferences } from './Harmony'
import { suggestTab } from './recognize'
import './transcribe.css'

const strings = ['e', 'B', 'G', 'D', 'A', 'E']
const rates = [0.5, 0.65, 0.8, 1]
const tuning = [64, 59, 55, 50, 45, 40]
const draftKey = 'guitar:transcribe:tab-v1'
type Step = (number | null)[]
type Reading = Analysis & { start: number; end: number }
type Preview = Reading & { bpm: number; offset: number; easy: boolean; prior: HarmonyPreferences }
type Origin = Pick<Preview, 'start' | 'end' | 'offset' | 'track' | 'easy'>
type Draft = { steps: Step[]; bpm: number; quarters: boolean[]; origin?: Origin }
type Snapshot = Draft & { cursor: number; row: number; atEnd: boolean; harmony: HarmonyPreferences }

// The user's source and uncommitted edits survive hash navigation only.
// Keep the File, not decoded sample buffers or running analysis workers.
let recording: { file: File; start: number; end: number } | null = null
let draftOrigin: Origin | undefined
let pending: { reading: Preview | null; detected: Reading | null; harmony: HarmonyPreferences } | null = null
const undoStacks = new Map<string, Snapshot[]>()

function emptyBar(): Step[] {
  return Array.from({ length: 8 }, () => strings.map(() => null))
}

type Exercise = {
  echo?: string
  name: string
  groups: number[][][]
  bpm: number
  stride: number
  hint: string
  lesson?: number
}

const basic: Exercise = {
  name: '听音练习 · 2 弦上的三个音',
  groups: [0, 1, 0, 3, 1, 3, 3, 0].map((f) => [[2, f]]),
  bpm: 80,
  stride: 1,
  hint: '先慢放听一遍，用 2 弦 0、1、3 品填满八格，再核对答案。',
}

function dictation(lesson: number | undefined, echo: string | null): Exercise {
  if (
    lesson === undefined &&
    echo?.length === 4 &&
    [...echo].every((c) => echoFrets.includes(parseInt(c, 10)))
  ) {
    return {
      name: '旋律回声 · 给这四个音配和弦',
      echo,
      groups: [...echo].flatMap((f) => [[[2, Number(f)]], []]),
      bpm: 95,
      stride: 2,
      hint: '打开「随谱伴奏」，换个和弦听听最后一个音还稳不稳。',
    }
  }
  if (lesson === undefined || lesson < 16 || lesson > 19) return basic
  const { title, demo } = lessons[lesson]
  // The course clock advances one column at a time. The TAB editor uses eighth notes.
  const stride = lesson === 16 ? 1 : 2
  const groups: number[][][] = Array.from(
    { length: Math.ceil((demo.steps.length * stride) / 8) * 8 },
    () => []
  )
  demo.steps.forEach((chord, i) => {
    groups[i * stride] = chord
  })
  return {
    name: '第 ' + (lesson + 1) + ' 课 · ' + title,
    groups,
    bpm: (demo.bpm * stride) / 2,
    stride,
    lesson,
    hint: [
      '用 4 弦空弦记下每次拨弦。听到停顿时，点下一处起音所在的格子。',
      '从 3 弦 5 品出发，每拍一个音。自动移格每次前进一拍，共六个音，最后两拍留空。',
      '先找两个小节开头的低音。再找每拍的高音，最后一拍把和弦的音填在同一列。',
      '每拍占两格。在第 1、3、5、7 格填音，后半拍让它继续响。先填低音，再把同时响起的高音写在同一列。',
    ][lesson - 16],
  }
}

function makeExercise(exercise: Exercise) {
  const rate = 44100
  const slot = (rate * 30) / exercise.bpm
  const size = Math.round(slot * exercise.groups.length) * 2
  const data = waveData(size, rate)
  const notes = new Map<string, Float32Array>()
  exercise.groups.forEach((group, i) => {
    if (!group.length) return
    const voices = group.map(([s, f]) => {
      const key = s + '-' + f
      if (!notes.has(key)) notes.set(key, stringPCM(tuning[s - 1] + f, 'reference', s))
      return notes.get(key)!
    })
    const start = Math.round(i * slot)
    const end = Math.round((i + exercise.stride) * slot)
    const gain = 32767 / Math.sqrt(voices.length)
    const spread = voices.length > 2 ? strumDelay * rate : 0
    for (let j = start; j < end; j++) {
      let sum = 0
      for (let v = 0; v < voices.length; v++) {
        const offset = j - start - Math.round(v * spread)
        if (offset >= 0) sum += voices[v][offset]
      }
      const fade = Math.min(1, (end - j) / 1800)
      data.setInt16(44 + j * 2, gain * Math.tanh(sum) * fade, true)
    }
  })
  return new File([data.buffer], exercise.name + '.wav', { type: 'audio/wav' })
}

function comparePitches(exercise: Exercise, step: Step, i: number) {
  const expected = exercise.groups[i].map(([s, f]) => tuning[s - 1] + f).sort()
  const pitches = step.flatMap((fret, s) => (fret === null ? [] : [tuning[s] + fret])).sort()
  return { expected, pitches, same: expected.join() === pitches.join() }
}

function CheckExercise({
  steps,
  exercise,
  locate,
}: {
  steps: Step[]
  exercise: Exercise
  locate: (i: number) => void
}) {
  const [checked, setChecked] = useState(false)
  const [reveal, setReveal] = useState(false)
  const missed: { index: number; detail: string }[] = []
  let total = 0
  let wrongPitch = false
  const numbered = (i: number) =>
    steps.length > 8 ? `第 ${Math.floor(i / 8) + 1} 小节第 ${(i % 8) + 1} 格` : `第 ${i + 1} 格`
  steps.forEach((step, i) => {
    const { expected, pitches, same } = comparePitches(exercise, step, i)
    if (expected.length) total++
    if (!same) {
      const diff = pitches.length - expected.length
      let detail = diff === 0 ? '音高不同' : diff > 0 ? '多了 ' + diff + ' 个音' : '少了 ' + -diff + ' 个音'
      if (!diff && pitches.length === 1) {
        const offset = pitches[0] - expected[0]
        detail = (offset > 0 ? '高了 ' : '低了 ') + Math.abs(offset) + ' 个半音'
        wrongPitch = true
      }
      missed.push({ index: i, detail })
    }
  })
  return (
    <div className="tr-challenge">
      <div className="tr-head">
        <div>
          <strong>
            {exercise.name} · {exercise.bpm} BPM
          </strong>
          <p>按每格的音高核对，换弦弹出相同音高也算对。{steps.length > 8 ? '两个小节一起检查。' : ''}</p>
        </div>
        <div className="tr-group">
          <button className="tr-action tr-primary" onClick={() => setChecked(!checked)}>
            {checked ? '收起结果' : steps.length > 8 ? '核对两小节' : '核对本节'}
          </button>
          <button className="tr-action" onClick={() => setReveal(!reveal)}>
            {reveal ? '隐藏品号' : '显示品号'}
          </button>
        </div>
      </div>
      {checked &&
        (missed.length ? (
          <div className="tr-corrections">
            <p role="status">
              <strong>还有 {missed.length} 格需要修改</strong>
              　点提示回到错格，先听你写的，再听目标。漏写的音只播放目标。
              {wrongPitch && '同一根弦往高品移一品，就升高一个半音。'}
            </p>
            {missed.map(({ index, detail }) => (
              <button key={index} className="tr-action" onClick={() => locate(index)}>
                {numbered(index)} · {detail}
              </button>
            ))}
          </div>
        ) : (
          <p role="status">
            <strong>
              {exercise === basic ? '答对' : '起音格正确'} {total} / {total}
            </strong>
            {'　'}
            {exercise.lesson === 19
              ? '试试给两小节配和弦。只看第二小节，哪些音能组成一个三和弦？'
              : '关掉提示，跟着原速再弹一遍。'}
            {exercise.lesson !== undefined && (
              <a className="text-link" href={'#/courses/' + exercise.lesson + '?quiz=1'}>
                回课后小测 →
              </a>
            )}
          </p>
        ))}
      {reveal &&
        (exercise === basic ? (
          <p>
            2 弦参考品号　<b>{exercise.groups.map((g) => g[0][1]).join('　')}</b>
          </p>
        ) : (
          <div className="tr-answers">
            {exercise.groups.map(
              (group, i) =>
                group.length > 0 && (
                  <p key={i}>
                    <strong>{numbered(i)}</strong>　{group.map(([s, f]) => s + ' 弦 ' + f + ' 品').join('、')}
                  </p>
                )
            )}
            <p>
              {exercise.stride === 2
                ? '每次拨弦持续一拍。后半格延音，不用再填。' +
                  (exercise.lesson === 17 ? '最后两拍休止。' : '')
                : '其余格子休止。'}
            </p>
          </div>
        ))}
    </div>
  )
}

function readDraft(key: string, exercise?: Exercise) {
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

function downloadTab({ steps, bpm, quarters }: Draft, chords?: string[], preview?: Origin) {
  const rows = [`Standard tuning (E A D G B e)  |  4/4  |  ${bpm} BPM  |  1 slot = 1/8 note`, '']
  if (preview)
    rows.push(
      `Source: ${tracks[preview.track]}  |  ${timestamp(preview.start)} – ${timestamp(preview.end)}  |  Beat grid +${preview.offset.toFixed(2)} s` +
        (preview.easy ? '  |  Frets 0-8' : ''),
      ''
    )
  if (quarters.some(Boolean)) rows.push('~ = hold the preceding note for another half beat', '')
  if (chords) rows.push('Suggested accompaniment above each bar', '')
  for (let index = 0; index < steps.length; index += 16) {
    if (preview)
      rows.push(`Bar ${index / 8 + 1}  ·  ${timestamp(preview.start + preview.offset + (index * 30) / bpm)}`)
    const chunk = steps.slice(index, index + 16)
    const bar = chunk
      .map((_, i) => (i % 2 ? ' &  ' : ` ${(i % 8) / 2 + 1}  `) + (i % 8 === 7 ? ' ' : ''))
      .join('')
    if (chords)
      rows.push(
        '  ' +
          chords
            .slice(index / 8, index / 8 + 2)
            .map((c) => c.padEnd(33))
            .join('')
            .trimEnd()
      )
    rows.push('  ' + bar)
    strings.forEach((label, s) => {
      rows.push(
        label +
          '|' +
          chunk
            .map((step, i) => {
              const hold = i % 2 && quarters[(index + i - 1) / 2] && chunk[i - 1][s] !== null
              return String(step[s] ?? (hold ? '~' : '')).padStart(2, '-') + '--' + (i % 8 === 7 ? '|' : '')
            })
            .join('')
      )
    })
    rows.push('')
  }
  const url = URL.createObjectURL(new Blob([rows.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  const name =
    preview && recording
      ? recording.file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[<>:"/\\|?*]/g, '-')
          .slice(0, 64)
      : 'FretLab'
  const part = preview
    ? '-' + tracks[preview.track] + '-' + preview.start.toFixed(1) + '-' + preview.end.toFixed(1) + 's'
    : ''
  link.download = name + part + '-' + bpm + 'bpm' + (chords ? '-和弦' : '') + '.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Transcribe({
  lesson,
  echo,
  importing,
}: {
  lesson?: number
  echo: string | null
  importing: boolean
}) {
  const [exercise] = useState(() => dictation(lesson, echo))
  const [mode, setMode] = useState<'course' | 'draft' | 'practice'>(exercise === basic ? 'draft' : 'course')
  return (
    <div className="tr-studio">
      {/* Don't decode a personal recording on a lesson link. Once opened, keep its undo history. */}
      {mode !== 'course' && (
        <div className="tr-session" hidden={mode !== 'draft'}>
          <Session
            importing={importing}
            visible={mode === 'draft'}
            course={exercise !== basic}
            switchMode={() => setMode('practice')}
          />
        </div>
      )}
      {mode !== 'draft' && (
        <Session exercise={exercise} course={exercise !== basic} switchMode={() => setMode('draft')} />
      )}
    </div>
  )
}

function autoBpm({ track, tempo }: Reading) {
  return track === 'vocals' && tempo.confident && tempo.bpm <= 100 ? tempo.bpm * 2 : tempo.bpm
}

function Session({
  importing = false,
  visible = true,
  exercise,
  course,
  switchMode,
}: {
  importing?: boolean
  visible?: boolean
  exercise?: Exercise
  course: boolean
  switchMode: () => void
}) {
  const practicing = !!exercise
  const stride = exercise?.stride ?? 1
  const key = exercise?.echo
    ? draftKey + '-echo-' + exercise.echo
    : exercise
      ? draftKey + '-' + (exercise.lesson ?? 'basic')
      : draftKey
  const player = useRef<HTMLAudioElement>(null)
  const solo = useRef<HTMLAudioElement>(null)
  const [shortcut, setShortcut] = useState<HTMLDivElement | null>(null)
  const [initial] = useState(() => readDraft(key, exercise))
  const [draft, setDraft] = useState<Draft>(() => ({
    ...initial,
    origin: exercise ? undefined : draftOrigin,
  }))
  const [detected, setDetected] = useState<Reading | null>(() =>
    exercise ? null : (pending?.detected ?? null)
  )
  const [reading, setReading] = useState<Preview | null>(() => (exercise ? null : (pending?.reading ?? null)))
  const [reviewPos, setReviewPos] = useState(0)
  const [calibrating, setCalibrating] = useState(false)
  const [sourceOpen, setSourceOpen] = useState(
    () =>
      importing ||
      (!exercise?.echo &&
        !reading &&
        ((!practicing && !!recording) || !initial.steps.some((step) => step.some((n) => n !== null))))
  )
  const [arranging, arrange] = useState(!!exercise?.echo)
  const [performing, setPerforming] = useState(!!exercise?.echo)
  const [record, setRecord] = useState(false)
  const [overwrite, setOverwrite] = useState(false)
  const [discard, setDiscard] = useState<(() => void) | null>(null)
  const [rate, setRate] = useState(1)
  const playbackRate = useRef(1)
  const source = useRef<HTMLElement>(null)
  const studio = useRef<HTMLElement>(null)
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
  const reviewing = !!reading
  const origin = exercise ? undefined : (reading ?? draft.origin)
  const playView = reviewing || performing
  const echoPlayback = !!exercise?.echo && performing && !reviewing
  const [saved, setSaved] = useState(true)
  const [cursor, setCursor] = useState(initial.cursor)
  const [row, setRow] = useState(initial.row)
  const [fretKey, setFretKey] = useState(0)
  const [advance, setAdvance] = useState(initial.advance)
  const [atEnd, setAtEnd] = useState(initial.atEnd)
  const [loopBar, setLoopBar] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [history, setHistory] = useState(() => undoStacks.get(key) ?? [])
  const [playing, setPlaying] = useState<number | null>(null)
  const [following, setFollowing] = useState(false)
  const animation = useRef(0)
  const current = playing ?? (reviewing ? Math.min(reviewPos, steps.length - 1) : cursor)
  const bar = Math.floor(current / 8)
  const first = bar * 8
  const measure = steps.slice(first, first + 8)
  const hasNotes = steps.some((step) => step.some((note) => note !== null))
  const hasSound = loopBar ? measure.some((step) => step.some((note) => note !== null)) : hasNotes
  const dirty =
    (!practicing && draft.steps.length > 8) || draft.steps.some((step) => step.some((f) => f !== null))
  const page = Math.floor(current / 16) * 16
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
  const beat = Math.floor(current / 2)
  const onset = quarters[beat] ? beat * 2 : current
  const downbeat = tab[beat * 2]
  const offbeat = tab[beat * 2 + 1]
  const harmony = useHarmony(tab, 2, 4, exercise ? initial.harmony : (pending?.harmony ?? initial.harmony))
  const preferences = reading?.prior ?? harmony.preferences
  const score = useMemo(() => tab.slice(page, page + 16), [tab, page])
  const chords = useMemo(
    () => (harmony.enabled ? harmony.chords.slice(page / 8, page / 8 + 2) : undefined),
    [harmony.enabled, harmony.chords, page]
  )
  const positions = score.flat().map(([s, f]) => ({ s: s - 1, f }))
  const frets = record ? 24 : Math.max(12, ...positions.map((p) => p.f))

  // Keep the hand-written score in view if recognition finishes while the learner is editing.
  useEffect(() => {
    if (visible && detected && sourceOpen) {
      review(detected)
      setDetected(null)
    }
  }, [detected, sourceOpen, visible])

  useEffect(() => {
    if (!practicing)
      pending = reading || detected ? { reading, detected, harmony: harmony.preferences } : null
  }, [practicing, reading, detected, harmony.preferences])

  useEffect(() => {
    if (history.length) undoStacks.set(key, history)
    else undoStacks.delete(key)
  }, [key, history])

  useEffect(() => {
    if (!practicing) draftOrigin = draft.origin
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          steps: draft.steps,
          quarters: draft.quarters,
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

  useEffect(
    () => () => {
      cancelAnimationFrame(animation.current)
      audio.stop()
    },
    []
  )

  function stopTab() {
    setFollowing(false)
    cancelAnimationFrame(animation.current)
    audio.stop()
    setPlaying(null)
  }

  function stopAll() {
    stopTab()
    player.current?.pause()
    solo.current?.pause()
  }

  function showSource(open: boolean) {
    stopAll()
    setSourceOpen(open)
  }

  function changeRate(value: number) {
    playbackRate.current = value
    setRate(value)
  }

  function changeSource(action: () => void) {
    if (!reviewing) {
      action()
      return
    }
    stopAll()
    setDiscard(() => action)
  }

  // Hear the measured pitches on the guitar before they are rounded to TAB slots.
  function hearSinging() {
    stopAll()
    if (!reading || following) return
    audio.unlock()
    const { notes, offset, start, end } = reading
    const slot = 30 / bpm
    const limit = end - start
    let time = current === 0 ? 0 : offset + current * slot
    let next = 0
    while (next < notes.length && notes[next].startTimeSeconds + notes[next].durationSeconds <= time) next++
    if (next === notes.length) {
      time = 0
      next = 0
    }
    let last = audio.now()
    setFollowing(true)
    function tick() {
      const now = audio.now()
      const speed = playbackRate.current
      time += (now - last) * speed
      last = now
      if (time >= limit) {
        setFollowing(false)
        setPlaying(null)
        setReviewPos(0)
        return
      }
      const index = Math.min(steps.length - 1, Math.max(0, Math.round((time - offset) / slot)))
      setPlaying(index)
      setReviewPos(index)
      while (next < notes.length && notes[next].startTimeSeconds < time + 0.12 * speed) {
        const note = notes[next++]
        const at = Math.max(time, note.startTimeSeconds)
        const duration = note.startTimeSeconds + note.durationSeconds - at
        if (duration > 0) audio.note(note.pitchMidi, now + (at - time) / speed, duration / speed, 0.62)
      }
      animation.current = requestAnimationFrame(tick)
    }
    tick()
  }

  function playTab() {
    if (playing !== null) {
      stopTab()
      return
    }
    solo.current?.pause()
    player.current?.pause()
    audio.unlock()
    audio.stop()
    let previous = audio.now() + 0.03
    const initialSlot = origin && !loopBar ? current : 0
    const length = 30 / bpm
    let elapsed = initialSlot * length
    const sequence = loopBar ? measure : steps
    let next = initialSlot
    function tick() {
      // Count score time separately so changing listening speed never moves the cursor.
      const now = audio.now()
      const speed = playbackRate.current
      elapsed += (now - previous) * speed
      previous = now
      const index = Math.max(initialSlot, Math.floor(elapsed / length))
      if (!loopBar && index >= sequence.length) {
        setPlaying(null)
        if (origin) (reviewing ? setReviewPos : setCursor)(0)
        return
      }
      const position = loopBar ? first + (index % 8) : index
      setPlaying(position)
      if (origin) (reviewing ? setReviewPos : setCursor)(position)
      // Queue the next pluck on the audio clock so frame timing doesn't set the tempo.
      next = Math.max(next, index)
      while (next * length <= elapsed + 0.12 * speed && (loopBar || next < sequence.length)) {
        const at = now + (next * length - elapsed) / speed
        if (harmony.enabled && (next === initialSlot || next % 8 === 0)) {
          const voicing = harmony.voicings[loopBar ? bar : Math.floor(next / 8)] ?? []
          voicing.forEach(([s, f], i) =>
            audio.note(
              tuning[s - 1] + f,
              at + i * 0.022,
              (length * Math.min(6.5, 8 - (next % 8))) / speed,
              0.42 / Math.sqrt(voicing.length),
              s,
              'acoustic'
            )
          )
        }
        const slot = loopBar ? first + (next % 8) : next
        const chord = steps[slot]
        const duration = (length * (quarters[Math.floor(slot / 2)] ? 2 : 1)) / speed
        const gain = 0.84 / Math.sqrt(Math.max(1, chord.filter((f) => f !== null).length))
        chord.forEach((fret, s) => {
          if (fret !== null) audio.note(tuning[s] + fret, at, duration, gain, s + 1)
        })
        next++
      }
      animation.current = requestAnimationFrame(tick)
    }
    tick()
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

  function select(position: number, hear = false) {
    stopTab()
    if (origin) player.current?.pause()
    if (reviewing) setReviewPos(position)
    else {
      setCursor(position)
      setAtEnd(false)
    }
    if (hear) {
      solo.current?.pause()
      player.current?.pause()
      audio.unlock()
      const duration = (quarters[Math.floor(position / 2)] ? 60 : 30) / bpm / rate
      tab[position].forEach(([s, f]) => audio.note(tuning[s - 1] + f, undefined, duration, 0.6, s))
    }
  }

  function hearLeap(markers: number[]) {
    const target = markers.find((i) => i > current) ?? markers[0]
    let before = target - 1
    while (before > 0 && !tab[before].length) before--
    select(target)
    audio.unlock()
    const start = audio.now()
    const slot = 30 / bpm / rate
    for (const i of [before, target]) {
      const duration = slot * (quarters[Math.floor(i / 2)] ? 2 : 1)
      tab[i].forEach(([s, f]) => audio.note(tuning[s - 1] + f, start + (i - before) * slot, duration, 0.6, s))
    }
  }

  function edit(
    next: Step[],
    position: number,
    end = false,
    tempo = bpm,
    lengths = quarters,
    link: Origin | null = next.length === draft.steps.length ? (draft.origin ?? null) : null
  ) {
    stopTab()
    setConfirmClear(false)
    setHistory((previous) => [...previous.slice(-29), { ...draft, cursor, row, atEnd, harmony: preferences }])
    setDraft({ steps: next, bpm: tempo, quarters: exercise ? [] : lengths, origin: link ?? undefined })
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
    edit(steps, position, false, bpm, quarters, alignment)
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

  function moveOnSheet(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      if (playing === null && steps[cursor][row] !== null) chooseFret(null)
      return
    }
    const column = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const line = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    if (!column && !line) return
    e.preventDefault()
    const position = cursor + column
    const nextRow = row + line
    if (position < 0 || position >= steps.length || nextRow < 0 || nextRow >= strings.length) return
    select(position)
    setRow(nextRow)
    e.currentTarget.querySelectorAll('button')[(position % 8) * strings.length + nextRow].focus()
  }

  function undo() {
    const last = history[history.length - 1]
    if (!last) return
    stopTab()
    setHistory(history.slice(0, -1))
    setDraft({ steps: last.steps, bpm: last.bpm, quarters: last.quarters, origin: last.origin })
    harmony.restore(last.harmony)
    setCursor(last.cursor)
    setRow(last.row)
    setAtEnd(last.atEnd && advance)
    setConfirmClear(false)
  }

  return (
    <>
      <header className="tr-intro">
        <div>
          {exercise?.echo && (
            <a href="#/ear?mode=echo" className="text-link">
              <ChevronLeft size={15} />
              回旋律回声
            </a>
          )}
          <h1>{exercise?.echo ? '给旋律配和弦' : practicing ? '听写练习' : '扒谱工作台'}</h1>
          {exercise && (sourceOpen || !playView || echoPlayback) && <p>{exercise.hint}</p>}
        </div>
        <div className="tr-group">
          {practicing && (
            <button
              className="tr-reset"
              onClick={() => {
                stopAll()
                changeSource(switchMode)
              }}
            >
              <ChevronLeft size={15} /> 回到我的草稿
            </button>
          )}
          <div className="view-tabs">
            <button
              className={detected ? 'tr-ready' : undefined}
              aria-pressed={sourceOpen}
              onClick={() => {
                showSource(true)
              }}
            >
              {detected ? <ScanLine size={16} /> : <AudioLines size={16} />}
              {detected ? '查看识别结果' : practicing ? '原音' : '音频与识别'}
            </button>
            {reviewing ? (
              <button aria-pressed={!sourceOpen} onClick={() => showSource(false)}>
                <ScanLine size={16} />
                识别预览
              </button>
            ) : (
              <>
                <button
                  aria-pressed={!sourceOpen && !performing}
                  onClick={() => {
                    showSource(false)
                    setPerforming(false)
                    setRecord(false)
                  }}
                >
                  <PencilLine size={15} />
                  写谱
                </button>
                <button
                  aria-pressed={!sourceOpen && performing}
                  onClick={() => {
                    showSource(false)
                    setPerforming(true)
                  }}
                >
                  <Guitar size={16} />
                  演奏
                </button>
              </>
            )}
          </div>
          {hasNotes && (
            <button
              className="tr-action"
              aria-expanded={!sourceOpen && arranging}
              onClick={() => {
                arrange(sourceOpen || !arranging)
                showSource(false)
              }}
            >
              {!sourceOpen && arranging ? '收起配和弦' : '配和弦'}
              {harmony.enabled && ' · 伴奏已开'} <ChevronRight size={15} />
            </button>
          )}
        </div>
      </header>
      <SourcePlayer
        visible={visible}
        source={source}
        open={sourceOpen}
        rate={rate}
        changeRate={changeRate}
        changeSource={changeSource}
        player={player}
        solo={solo}
        stopTab={stopTab}
        exercise={exercise}
        course={course}
        switchMode={switchMode}
        shortcut={shortcut}
        fallback={draft.bpm}
        grid={
          origin
            ? { start: origin.start + origin.offset, end: origin.end, bpm, current, size: steps.length }
            : null
        }
        onPosition={reviewing ? setReviewPos : setCursor}
        onRead={(result) => {
          setDetected(result)
          if (!result) {
            setDraft((d) => ({ ...d, origin: undefined }))
            setHistory((stack) => stack.map((item) => ({ ...item, origin: undefined })))
          }
        }}
        reviewing={reviewing}
      />
      {discard && (
        <Modal title="放弃识别预览？" close={() => setDiscard(null)}>
          <p>这次识别的音符和配和弦选择将会丢失。原来的{practicing ? '练习谱' : '草稿'}会保留。</p>
          <div className="tr-group">
            <button className="tr-action" onClick={() => setDiscard(null)}>
              继续预览
            </button>
            <button
              className="tr-action tr-danger"
              onClick={() => {
                review(null)
                setDiscard(null)
                discard()
              }}
            >
              确认放弃
            </button>
          </div>
        </Modal>
      )}
      {overwrite && reading && (
        <Modal title={practicing ? '替换练习谱？' : '保存到已有草稿'} close={() => setOverwrite(false)}>
          {!practicing && <p>追加会沿用草稿的 {draft.bpm} BPM 重新排谱，可能合并短音，且不再关联原音。</p>}
          <p>替换会用当前预览覆盖全部小节，可用「撤销」找回上一版。</p>
          <div className="tr-group">
            <button className="tr-reset" onClick={() => setOverwrite(false)}>
              取消
            </button>
            {!practicing && (
              <button
                className="tr-action tr-primary"
                onClick={() => {
                  const extra = suggestTab(
                    reading.notes,
                    draft.bpm,
                    reading.end - reading.start - reading.offset,
                    -reading.offset,
                    reading.track === 'vocals',
                    reading.easy
                  )
                  const prior = Array.from({ length: draft.steps.length / 2 }, (_, i) => !!draft.quarters[i])
                  edit(
                    [...draft.steps, ...extra.steps],
                    draft.steps.length,
                    false,
                    draft.bpm,
                    prior.concat(extra.quarters)
                  )
                  setPerforming(false)
                  review(null)
                }}
              >
                追加到末尾
              </button>
            )}
            <button className="tr-action tr-danger" onClick={savePreview}>
              确认替换
            </button>
          </div>
        </Modal>
      )}
      <section className="tr-panel tr-editor" ref={studio} hidden={sourceOpen}>
        {(origin || reading) && (
          <div className="tr-review">
            {proposal && reading && (
              <div className="tr-head">
                <div className="tr-group">
                  <strong>
                    {tracks[reading.track]} · {proposal.count} 个音
                  </strong>
                  {reading.track === 'vocals' && !exercise && (
                    <div className="tr-speed">
                      {['全音域', '低把位 0–8 品'].map((name, i) => (
                        <button
                          key={name}
                          aria-pressed={reading.easy === !!i}
                          onClick={() => {
                            stopAll()
                            setReading({ ...reading, easy: !!i })
                          }}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}
                  {reading.track === 'vocals' && !exercise && (
                    <button
                      className="tr-action tr-singing"
                      onClick={hearSinging}
                      title="用吉他按人声检测的原始起音和时长演奏，保留谱格外的转音"
                    >
                      {following ? <Square size={14} /> : <AudioLines size={15} />}
                      {following ? '停止试听' : '听演唱节奏'}
                    </button>
                  )}
                  {exercise && '尚未写入'}
                </div>
                {!exercise && (
                  <button
                    className="tr-reset"
                    aria-expanded={calibrating}
                    onClick={() => setCalibrating(!calibrating)}
                  >
                    <span className={reading.tempo.confident ? '' : 'tr-warning'}>
                      {bpm} BPM{!reading.tempo.confident && ' · 待核对'}
                    </span>
                    {calibrating ? '收起校准' : '校准节拍'} <ChevronRight size={14} />
                  </button>
                )}
              </div>
            )}
            {reading && !exercise && calibrating && (
              <div className="tr-calibrate">
                <label>
                  谱速
                  <input
                    key={'bpm-' + bpm}
                    aria-label="识别速度"
                    type="number"
                    min={40}
                    max={200}
                    step={0.01}
                    defaultValue={bpm}
                    onBlur={(e) => {
                      const next = e.currentTarget.valueAsNumber
                      if (e.target.validity.valid && Number.isFinite(next)) align(next, reading.offset)
                      else e.currentTarget.value = String(bpm)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                  BPM
                </label>
                <label>
                  起拍偏移
                  <input
                    key={'offset-' + reading.offset}
                    aria-label="起拍偏移秒数"
                    type="number"
                    step={0.01}
                    min={0}
                    max={Math.min(2, reading.end - reading.start - 0.01)}
                    defaultValue={reading.offset.toFixed(2)}
                    onBlur={(e) => {
                      if (e.target.value && e.target.validity.valid) align(bpm, e.target.valueAsNumber)
                      else e.target.value = reading.offset.toFixed(2)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                  秒
                </label>
                <span>
                  {bpm === reading.tempo.bpm * 2 && '慢歌用双倍谱速细分短音。'}
                  调整会重新排谱。只想慢听，请用倍速。
                </span>
                {(reading.offset !== reading.tempo.offset || bpm !== autoBpm(reading)) && (
                  <button className="tr-reset" onClick={() => align(autoBpm(reading), reading.tempo.offset)}>
                    还原节拍
                  </button>
                )}
              </div>
            )}
            {origin && (
              <div className="tr-scrub">
                <button onClick={() => select(0)} title="回到谱首" aria-label="回到谱首">
                  <SkipBack size={14} />
                </button>
                <time>
                  {timestamp(Math.min(origin.end, origin.start + origin.offset + (current * 30) / bpm))}
                </time>
                <div>
                  <input
                    aria-label={reading ? '识别谱位置' : '草稿位置'}
                    type="range"
                    min={0}
                    max={steps.length - 1}
                    value={current}
                    onChange={(e) => select(e.target.valueAsNumber)}
                  />
                  {proposal?.review.map((i) => (
                    <i key={i} style={{ left: (i * 100) / (steps.length - 1) + '%' }} />
                  ))}
                </div>
                <time>{timestamp(origin.end)}</time>
                {proposal && proposal.review.length > 0 && (
                  <button
                    title="播放跳进前后的两个音。两拍内跳进八度或跨八品时建议核对原音。"
                    onClick={() => hearLeap(proposal.review)}
                  >
                    复听跳进 · {proposal.review.length} 处 <ChevronRight size={13} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div className="tr-toolbar">
          <div className="tr-group">
            {hasNotes && (
              <>
                <button
                  className="tr-action tr-primary"
                  onClick={playTab}
                  disabled={!hasSound || following}
                  title={hasSound ? '' : '当前小节没有可播放的音'}
                >
                  {playing === null || following ? (
                    <>
                      <Play size={15} fill="currentColor" />
                      {loopBar
                        ? '循环第 ' + (bar + 1) + ' 小节'
                        : reviewing
                          ? '试听识别谱'
                          : origin
                            ? '从此听谱'
                            : steps.length > 8
                              ? '试听整谱'
                              : '试听'}
                    </>
                  ) : (
                    <>
                      <Square size={13} fill="currentColor" />
                      {loopBar ? '停止循环' : '停止'}
                    </>
                  )}
                </button>
                <button
                  className="tr-action"
                  onClick={() => setLoopBar(!loopBar)}
                  aria-pressed={loopBar}
                  disabled={playing !== null}
                >
                  <Repeat size={15} /> {loopBar ? '取消循环' : '小节循环'}
                </button>
              </>
            )}
            {!echoPlayback && (!reviewing || practicing) && (
              <>
                <Term
                  topic="tempo"
                  label="谱速"
                  onOpen={stopAll}
                  detail={
                    '每拍占两格。在 ' +
                    bpm +
                    ' BPM 下，一格约 ' +
                    (30 / bpm).toFixed(2) +
                    ' 秒。试听倍速只影响耳朵听到的速度，不会改动分格或导出的谱速。'
                  }
                />
                {reviewing && practicing ? (
                  <span className="tr-locked">
                    <LockKeyhole size={13} /> {bpm} BPM
                  </span>
                ) : (
                  <div className="tr-bpm">
                    <button
                      disabled={playing !== null || bpm === 40}
                      onClick={() => setDraft({ ...draft, bpm: Math.max(40, bpm - (exercise ? 1 : 5)) })}
                      aria-label="降低速度"
                    >
                      <Minus size={15} />
                    </button>
                    <span>{bpm} BPM</span>
                    <button
                      disabled={playing !== null || bpm === 200}
                      onClick={() => setDraft({ ...draft, bpm: Math.min(200, bpm + (exercise ? 1 : 5)) })}
                      aria-label="提高速度"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                )}
              </>
            )}
            <Select
              value={rates.indexOf(rate)}
              options={rates.map((n) => n + '×')}
              label="原音与谱面试听倍速"
              onChange={(i) => changeRate(rates[i])}
            />
          </div>
          {!echoPlayback && <div ref={setShortcut} className="tr-shortcuts" />}
          {reviewing ? (
            <div className="tr-group">
              <button
                className="tr-action"
                onClick={() =>
                  changeSource(() => {
                    showSource(true)
                    source.current
                      ?.querySelector('.tr-analyze')
                      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                  })
                }
              >
                放弃预览
              </button>
              <button
                className="tr-action tr-primary"
                disabled={!hasNotes}
                onClick={() => {
                  if (dirty) {
                    stopAll()
                    setOverwrite(true)
                  } else savePreview()
                }}
              >
                <Check size={16} />
                {practicing ? '写入练习谱' : '保存到草稿'}
              </button>
            </div>
          ) : history.length || (dirty && (!playView || record)) ? (
            <div className="tr-group">
              <button className="tr-action" onClick={undo} disabled={!history.length || playing !== null}>
                <Undo2 size={15} /> 撤销
              </button>
              {dirty && (!playView || record) && (
                <button
                  className="tr-action"
                  disabled={!dirty || playing !== null}
                  onClick={() => setConfirmClear(!confirmClear)}
                >
                  <Trash2 size={15} /> 清空
                </button>
              )}
            </div>
          ) : null}
        </div>
        {proposal && (practicing || reading?.easy || reading?.track === 'vocals' || proposal.omitted > 0) && (
          <div className="tr-notice">
            <span>
              {practicing
                ? '为对齐练习答案，预览锁定原谱速，选区外留空。可降倍速慢听。'
                : reading?.easy
                  ? '低把位只选 0–8 品能弹出的候选音，可能省略高音。切回全音域可对照。'
                  : reading?.track === 'vocals'
                    ? '「听演唱节奏」保留原始起音，谱面可能合并短转音。'
                    : ''}
              {reading?.track === 'vocals'
                ? proposal.review.length > 0 && ' 橙色标记是值得核对的大跳。'
                : proposal.omitted > 0 && '有 ' + proposal.omitted + ' 个音因重叠、指距或时间边界未写入。'}
              {mismatch >= 0 && (
                <span className="tr-warning">
                  {' '}
                  第 {Math.floor(mismatch / 8) + 1} 小节第 {(mismatch % 8) + 1}{' '}
                  格起与练习音高有出入，请重听原音。
                </span>
              )}
            </span>
          </div>
        )}
        {confirmClear && (
          <div className="tr-confirm">
            <span>确定清空全部小节？可先导出一份备份。</span>
            <div className="tr-group">
              <button className="tr-action" onClick={() => setConfirmClear(false)}>
                取消
              </button>
              <button
                className="tr-action tr-danger"
                onClick={() => {
                  harmony.reset()
                  edit(
                    exercise?.groups.map(() => strings.map(() => null)) ?? emptyBar(),
                    0,
                    false,
                    bpm,
                    [],
                    null
                  )
                  setRow(exercise ? exercise.groups[0][0][0] - 1 : 0)
                }}
              >
                确认清空
              </button>
            </div>
          </div>
        )}
        {!visible || sourceOpen ? null : playView ? (
          <div className="tr-performance">
            {!echoPlayback && (
              <div className="tr-head">
                <div className="tr-pager">
                  <button aria-label="上一小节" disabled={bar === 0} onClick={() => select(first - 8)}>
                    <ChevronLeft size={18} />
                  </button>
                  第 {bar + 1} / {steps.length / 8} 小节 · 第 {(beat % 4) + 1} 拍
                  {quarters[beat]
                    ? downbeat.length
                      ? ' · 一拍'
                      : ' · 休止'
                    : current % 2
                      ? ' · 后半拍'
                      : ' · 前半拍'}
                  <button
                    aria-label="下一小节"
                    disabled={first + 8 >= steps.length}
                    onClick={() => select(first + 8)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
                {!reviewing && (
                  <div className="tr-group">
                    <button className="tr-switch" aria-pressed={record} onClick={() => setRecord(!record)}>
                      点琴弦记谱
                      <i />
                    </button>
                    {record && (
                      <button
                        className="tr-switch"
                        aria-pressed={advance}
                        onClick={() => {
                          setAdvance(!advance)
                          setAtEnd(false)
                        }}
                      >
                        {stride === 2 ? '自动移一拍' : '自动移格'}
                        <i />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            <Board
              root={0}
              mode={13}
              frets={frets}
              positions={positions}
              playing={playing !== null}
              active={tab[onset].map(([s, f]) => ({
                s: s - 1,
                f,
              }))}
              follow
              onPick={({ s, f }) => {
                if (record && !reviewing && !(practicing && atEnd)) chooseFret(f, s)
              }}
            />
            <TabScore
              compact
              steps={score}
              joinedPairs={quarters.slice(page / 2, page / 2 + 8)}
              barOffset={page / 8}
              chords={chords}
              bpm={bpm}
              active={onset - page}
              onSelect={(i) => select(page + i, true)}
            />
          </div>
        ) : (
          <div className="tr-workspace">
            <div className="tr-sheet">
              <div className="tr-head">
                <div className="tr-pager">
                  <button
                    aria-label="上一小节"
                    disabled={bar === 0 || playing !== null}
                    onClick={() => {
                      setCursor(first - 8)
                      setAtEnd(false)
                    }}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <span>
                    第 {bar + 1} / {steps.length / 8} 小节
                  </span>
                  <button
                    aria-label="下一小节"
                    disabled={first + 8 >= steps.length || playing !== null}
                    onClick={() => {
                      setCursor(first + 8)
                      setAtEnd(false)
                    }}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
                {practicing ? (
                  <Term
                    topic="subdivision"
                    label="每格半拍"
                    onOpen={stopAll}
                    detail={
                      stride === 2
                        ? '本课每拍只拨一次。用数字格记下品号，接着的「和」让琴弦继续响。'
                        : '本段每个音只占半拍，空格休止。'
                    }
                  />
                ) : (
                  <button
                    className="tr-add"
                    onClick={() => edit([...steps, ...emptyBar()], steps.length)}
                    disabled={playing !== null}
                  >
                    <Plus size={15} /> 加一小节
                  </button>
                )}
              </div>
              <div
                className="tr-tab"
                role="group"
                aria-label="六线谱。方向键换格，回车试听，退格键擦除"
                onKeyDown={moveOnSheet}
              >
                <div className="tr-labels">
                  <span>4/4</span>
                  {strings.map((s, i) => (
                    <span key={s}>
                      {i + 1} <b>{s}</b>
                    </span>
                  ))}
                </div>
                {measure.map((step, i) => {
                  const held = i % 2 && quarters[(first + i - 1) / 2] ? measure[i - 1] : undefined
                  const duration = (quarters[Math.floor((first + i) / 2)] ? 60 : 30) / bpm / rate
                  return (
                    <div key={i} className={current === first + i ? 'tr-column tr-selected' : 'tr-column'}>
                      <span>{i % 2 ? (held?.some((f) => f !== null) ? '延' : '&') : i / 2 + 1}</span>
                      {step.map((fret, s) => (
                        <button
                          key={s}
                          tabIndex={cursor % 8 === i && row === s ? 0 : -1}
                          aria-label={`${s + 1} 弦第 ${i + 1} 格，${fret !== null ? `${fret} 品` : held?.[s] != null ? '延音' : '空白'}`}
                          aria-pressed={playing === null && current === first + i && row === s}
                          className={fret === null ? '' : 'tr-filled'}
                          style={{ '--tr-size': (s + 3) / 3 + 'px' } as React.CSSProperties}
                          onClick={() => {
                            stopTab()
                            setAtEnd(false)
                            setCursor(first + i)
                            setRow(s)
                            if (fret !== null) {
                              audio.unlock()
                              audio.note(tuning[s] + fret, undefined, duration, undefined, s + 1)
                            }
                          }}
                        >
                          <span>
                            {fret ??
                              (held?.[s] != null ? (
                                <i className="tr-hold" />
                              ) : current === first + i && row === s && playing === null ? (
                                '+'
                              ) : (
                                ''
                              ))}
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="tr-keypad">
              <div className="tr-head">
                <strong>
                  {row + 1} 弦 · {atEnd && !practicing ? '下节第 1 格' : '第 ' + ((cursor % 8) + 1) + ' 格'}
                </strong>
                <button
                  aria-pressed={advance}
                  className="tr-switch"
                  onClick={() => {
                    setAdvance(!advance)
                    setAtEnd(false)
                  }}
                >
                  {stride === 2 ? '自动移一拍' : '自动移格'}
                  <i />
                </button>
              </div>
              <div
                className="tr-keys"
                role="group"
                aria-label="方向键选品号，回车写入当前格"
                onKeyDown={(e) => {
                  if (e.altKey || e.ctrlKey || e.metaKey || !e.key.startsWith('Arrow')) return
                  e.preventDefault()
                  const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length
                  const up = e.key === 'ArrowUp'
                  const left = e.key === 'ArrowLeft'
                  const step = up || e.key === 'ArrowDown' ? columns : 1
                  e.currentTarget.querySelectorAll('button')[fretKey + (up || left ? -step : step)]?.focus()
                }}
              >
                {Array.from({ length: 25 }, (_, fret) => (
                  <button
                    key={fret}
                    tabIndex={fretKey === fret ? 0 : -1}
                    onFocus={() => setFretKey(fret)}
                    aria-pressed={!atEnd && steps[cursor][row] === fret}
                    disabled={playing !== null || (practicing && atEnd)}
                    onClick={() => chooseFret(fret)}
                  >
                    {fret}
                  </button>
                ))}
              </div>
              {hasNotes && (
                <button
                  className="tr-action tr-erase"
                  onClick={() => chooseFret(null)}
                  disabled={steps[cursor][row] === null || playing !== null}
                >
                  <Delete size={16} /> {atEnd ? '擦除末格音' : '擦除选中音'}
                </button>
              )}
            </div>
          </div>
        )}
        {hasNotes && !echoPlayback && (stride === 2 || !practicing) && (
          <div className="tr-duration">
            <div>
              <strong>第 {(beat % 4) + 1} 拍</strong>
              {offbeat.length
                ? downbeat.length
                  ? '前后各拨一次，每次半拍。'
                  : '前半拍休止，在「和」上拨弦。'
                : !downbeat.length
                  ? '整拍休止。' + (playView ? '' : '点数字下方的弦格，写下起音。')
                  : quarters[beat]
                    ? '拨一次，响满一拍。' + (playView ? '一个四分音符。' : '横线表示延音，不用再拨。')
                    : '拨半拍，后半拍休止。'}
            </div>
            <div className="tr-group">
              {!practicing && !playView && !offbeat.length && downbeat.length > 0 && (
                <button
                  className="tr-action"
                  disabled={playing !== null}
                  onClick={() => {
                    const next = quarters.slice()
                    next[beat] = !quarters[beat]
                    edit(steps, cursor, atEnd, bpm, next)
                  }}
                >
                  {quarters[beat] ? '改为半拍' : '延长到一拍'}
                </button>
              )}
              <button
                className="tr-action"
                disabled={playing !== null}
                title="用同一个音，先弹半拍再弹一拍"
                onClick={() => {
                  stopAll()
                  audio.unlock()
                  const notes = downbeat.length ? downbeat : offbeat.length ? offbeat : [[2, 0]]
                  const length = 60 / bpm / rate
                  const at = audio.now() + 0.04
                  for (const [s, f] of notes) {
                    const gain = 0.8 / Math.sqrt(notes.length)
                    audio.note(tuning[s - 1] + f, at, length / 2, gain, s)
                    audio.note(tuning[s - 1] + f, at + length, length, gain, s)
                  }
                }}
              >
                <Play size={13} /> 对比半拍和一拍
              </button>
            </div>
          </div>
        )}
        {atEnd && !reviewing && (
          <p className="tr-next">
            {practicing
              ? '已到练习末尾。点选谱面可修改，或在下方核对。'
              : '再输入品号将新建下一小节。点选谱面可修改原格。'}
          </p>
        )}
        {practicing && !reviewing && !(exercise.echo && playView) && (
          <CheckExercise
            steps={steps}
            exercise={exercise}
            locate={(i) => {
              stopAll()
              audio.unlock()
              const at = audio.now() + 0.04
              for (const [pass, group] of [tab[i], exercise.groups[i]].entries()) {
                group.forEach(([s, f]) =>
                  audio.note(tuning[s - 1] + f, at + pass * 0.85, 0.73, 0.8 / Math.sqrt(group.length), s)
                )
              }
              setCursor(i)
              setAtEnd(false)
              const line = steps[i].findIndex(
                (f, s) =>
                  f !== null && !exercise.groups[i].some(([string, fret]) => string === s + 1 && f === fret)
              )
              setRow(line >= 0 ? line : exercise.groups[i].find(([s]) => steps[i][s - 1] === null)![0] - 1)
              setPerforming(false)
              setRecord(false)
              requestAnimationFrame(() =>
                studio.current?.querySelector('.tr-sheet')?.scrollIntoView({ block: 'center' })
              )
            }}
          />
        )}
        <div className="tr-end">
          {(hasNotes || !saved) && (
            <span className={saved ? 'tr-status' : 'tr-warning'}>
              {reviewing
                ? ''
                : !saved
                  ? '无法自动保存，请导出备份'
                  : practicing
                    ? '独立练习谱 · 已保存'
                    : '草稿已自动保存到此浏览器'}
            </span>
          )}
          {!hasNotes && !playView && <span>点弦格选位置，再选品号。0 代表空弦。</span>}
          {!hasNotes && playView && !record && !reviewing && (
            <span>打开「点琴弦记谱」，把拨出的音写成谱。</span>
          )}
          {!playView && hasNotes && <span className="tr-key-hint">方向键换格 · 回车试听 · 退格擦除</span>}
          {rate !== 1 && <span>实听 {Math.round(bpm * rate * 10) / 10} BPM</span>}
          {playView && record && <span>点指板即可写入当前格</span>}
          {hasNotes && (
            <button
              className="tr-action"
              onClick={() =>
                downloadTab({ steps, bpm, quarters }, harmony.enabled ? harmony.chords : undefined, origin)
              }
            >
              <Download size={16} />
              下载六线谱
            </button>
          )}
        </div>
      </section>
      {visible && !sourceOpen && hasNotes && arranging && (
        <Harmony
          model={harmony}
          quarters={quarters}
          active={current}
          onSelect={(i) => select(i)}
          onStop={stopAll}
        />
      )}
    </>
  )
}

function timestamp(seconds: number) {
  const n = Math.round(seconds * 10)
  return `${Math.floor(n / 600)}:${String(Math.floor(n / 10) % 60).padStart(2, '0')}.${n % 10}`
}

async function waveform(file: File) {
  // Keep playback independent of waveform decoding for long files and unsupported codecs.
  const decoder = new OfflineAudioContext(2, 1, 44100)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  const downmix = new OfflineAudioContext(1, Math.ceil(buffer.length / 2), 22050)
  const node = downmix.createBufferSource()
  node.buffer = buffer
  node.connect(downmix.destination)
  node.start()
  const samples = (await downmix.startRendering()).getChannelData(0)
  return { samples, buffer, path: wavePath(samples, 260) }
}

function SampleLoop({ begin }: { begin: () => void }) {
  const transport = useTransport()
  const [picked, pick] = useState(-1)
  const slot = 30 / basic.bpm
  const [slices] = useState(() => {
    const shapes = new Map<number, string>()
    return basic.groups.map(([[s, f]]) => {
      const midi = tuning[s - 1] + f
      if (!shapes.has(midi)) {
        const attack = stringPCM(midi, 'reference', s).subarray(0, Math.round(44100 * slot))
        shapes.set(midi, wavePath(attack, 16))
      }
      return { s, midi, path: shapes.get(midi) }
    })
  })
  const active = transport.playing ? transport.pos : picked
  const matches = slices.flatMap((slice, i) => (slice.midi === slices[active]?.midi ? [i + 1] : []))
  function play(i: number, at: number) {
    const { s, midi } = slices[i]
    audio.note(midi, at, slot, 0.9, s, 'reference')
  }
  return (
    <div className="tr-sampler">
      <div className="tr-head">
        <div>
          <h2>听听哪几格是同一个音</h2>
          <small>2 弦 · 3 个音 · 每格半拍</small>
        </div>
        <button
          className="tr-action"
          onClick={() => {
            pick(-1)
            if (transport.playing) transport.stop()
            else transport.start(slices.length, slot, play)
          }}
        >
          {transport.playing ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
          {transport.playing ? '停止试听' : '试听 3 秒'}
        </button>
      </div>
      <div className="tr-slices">
        {slices.map((slice, i) => (
          <button
            key={i}
            className={matches.includes(i + 1) ? 'tr-unison' : undefined}
            aria-label={'听第 ' + (i + 1) + ' 格'}
            aria-pressed={active === i}
            onClick={() => {
              transport.stop()
              pick(i)
              audio.unlock()
              play(i, audio.now())
            }}
          >
            <svg aria-hidden viewBox="0 0 64 80" preserveAspectRatio="none">
              <path d={slice.path} stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
            </svg>
            {i + 1}
          </button>
        ))}
      </div>
      <div className="tr-head">
        <span role="status">
          {picked < 0 ? '点击任意一格，找出重复的音。' : '第 ' + matches.join('、') + ' 格音高相同。'}
        </span>
        <button className="tr-action tr-primary" onClick={begin}>
          用这段练听写 <ChevronRight size={15} />
        </button>
      </div>
    </div>
  )
}

function Waveform({
  wave,
  duration,
  time,
  start,
  end,
  locked,
  loop,
  seek,
  select,
}: {
  wave: string
  duration: number
  time: number
  start: number
  end: number
  locked: boolean
  loop: boolean
  seek: (time: number) => void
  select: (start: number, end: number) => void
}) {
  const drag = useRef<{ x: number; anchor: number; edge?: string } | null>(null)
  const [preview, setPreview] = useState<[number, number] | null>(null)
  const [left, right] = preview ?? [start, end]
  const selected = left > 0 || right < duration
  const minimum = Math.min(0.2, duration)

  function point(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.min(duration, Math.max(0, ((event.clientX - rect.left) / rect.width) * duration))
  }

  function range(edge: string | undefined, at: number, anchor: number): [number, number] {
    if (edge === 'left') return [Math.max(0, Math.min(at, end - minimum)), end]
    if (edge === 'right') return [start, Math.min(duration, Math.max(at, start + minimum))]
    const from = Math.min(at, anchor, duration - minimum)
    return [from, Math.max(from + minimum, at, anchor)]
  }

  return (
    <>
      <div
        className={'tr-wave' + (locked ? ' locked' : '')}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return
          const edge = (event.target as HTMLElement).dataset.edge
          drag.current = { x: event.clientX, anchor: point(event), edge }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          const move = drag.current
          if (!move || locked || !event.isPrimary) return
          if (!move.edge && Math.abs(move.x - event.clientX) < 4) setPreview(null)
          else setPreview(range(move.edge, point(event), move.anchor))
        }}
        onPointerUp={(event) => {
          const move = drag.current
          if (!move || !event.isPrimary) return
          const at = point(event)
          if (locked || (!move.edge && Math.abs(move.x - event.clientX) < 4)) seek(at)
          else if (!move.edge || event.clientX !== move.x) select(...range(move.edge, at, move.anchor))
          drag.current = null
          setPreview(null)
        }}
        onLostPointerCapture={() => {
          drag.current = null
          setPreview(null)
        }}
      >
        <input
          type="range"
          aria-label="音频位置"
          aria-valuetext={timestamp(time)}
          min="0"
          max={duration}
          step="0.1"
          value={time}
          onChange={(e) => seek(e.target.valueAsNumber)}
        />
        {wave && (
          <svg viewBox="0 0 1040 80" preserveAspectRatio="none">
            <path d={wave} stroke="currentColor" strokeWidth="2.7" />
            <path
              d={wave}
              stroke="var(--lime)"
              strokeWidth="2.7"
              style={{ clipPath: 'inset(0 ' + (1 - time / duration) * 100 + '% 0 0)' }}
            />
          </svg>
        )}
        {selected && (
          <div
            className="tr-mark"
            style={{ left: (left / duration) * 100 + '%', right: (1 - right / duration) * 100 + '%' }}
          >
            {!locked &&
              ['left', 'right'].map((edge, i) => (
                <span
                  key={edge}
                  data-edge={edge}
                  role="slider"
                  tabIndex={0}
                  title="拖动调整，方向键微调 0.1 秒"
                  aria-label={i ? '选段终点' : '选段起点'}
                  aria-valuenow={i ? right : left}
                  aria-valuetext={timestamp(i ? right : left)}
                  aria-valuemin={i ? start + minimum : 0}
                  aria-valuemax={i ? duration : end - minimum}
                  onKeyDown={(event) => {
                    const delta = event.key === 'ArrowLeft' ? -0.1 : event.key === 'ArrowRight' ? 0.1 : 0
                    if (!delta) return
                    event.preventDefault()
                    select(...range(edge, (i ? end : start) + delta, 0))
                  }}
                />
              ))}
          </div>
        )}
        <div className="tr-playhead" style={{ left: (time / duration) * 100 + '%' }} />
      </div>
      <div className="tr-selection">
        {selected ? (
          <>
            <span>
              {timestamp(left)} – {timestamp(right)} · 共 {timestamp(right - left)}
            </span>
            {!locked && (
              <button className="tr-reset" onClick={() => select(0, duration)}>
                恢复整曲
              </button>
            )}
          </>
        ) : (
          <span>
            {locked ? '正在识别整曲' : loop ? '整曲循环中，拖动波形可改选片段' : '点击定位，拖动选段'}
          </span>
        )}
      </div>
    </>
  )
}

function SourcePlayer({
  visible,
  source,
  open: expanded,
  rate,
  changeRate,
  changeSource,
  player,
  solo,
  stopTab,
  exercise,
  course,
  switchMode,
  shortcut,
  reviewing,
  onRead,
  fallback,
  grid,
  onPosition,
}: {
  visible: boolean
  source: RefObject<HTMLElement | null>
  open: boolean
  rate: number
  changeRate: (rate: number) => void
  changeSource: (action: () => void) => void
  player: RefObject<HTMLAudioElement | null>
  solo: RefObject<HTMLAudioElement | null>
  stopTab: () => void
  exercise?: Exercise
  course: boolean
  switchMode: () => void
  shortcut: HTMLDivElement | null
  reviewing: boolean
  onRead: (reading: Reading | null) => void
  fallback: number
  grid: { start: number; end: number; bpm: number; current: number; size: number } | null
  onPosition: (position: number) => void
}) {
  const practicing = !!exercise
  const picker = useRef<HTMLInputElement>(null)
  const onePass = useRef(false)
  const [file, setFile] = useState<File | null>(() =>
    exercise ? makeExercise(exercise) : (recording?.file ?? null)
  )
  const [drag, setDrag] = useState(false)
  const [wave, setWave] = useState('')
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [busy, setBusy] = useState<'split' | 'notes' | null>(null)
  const [samples, setSamples] = useState<Float32Array | null | undefined>(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState<Track | null>(null)
  const [start, setStart] = useState(() => (exercise ? 0 : (recording?.start ?? 0)))
  const [end, setEnd] = useState(() => (exercise ? 0 : (recording?.end ?? 0)))
  const [loop, setLoop] = useState(false)
  const [target, setTarget] = useState<Audition>({ name: 'mix' })
  const loaded = useRef<Track>('mix')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!practicing) recording = file ? { file, start, end } : null
  }, [practicing, file, start, end])

  useEffect(() => {
    if (!file || !player.current) return
    const track = player.current
    const stem = solo.current
    let active = true
    const url = URL.createObjectURL(file)
    track.src = url
    track.preservesPitch = true
    track.onloadedmetadata = () => {
      if (!Number.isFinite(track.duration) || track.duration <= 0) {
        setError('无法获取时长，请换一份 MP3 或 WAV 音频。')
        return
      }
      setDuration(track.duration)
      setEnd((value) => value || track.duration)
      if (recording?.file === file && recording.start) {
        track.currentTime = recording.start
        setTime(recording.start)
      }
      if (file.size <= 60 * 1024 * 1024 && track.duration <= 1200) {
        waveform(file)
          .then(({ path, samples, buffer }) => {
            if (active) {
              setWave(path)
              setBuffer(buffer)
              setSamples(samples)
            }
          })
          .catch(() => {
            if (active) setSamples(undefined)
          })
      } else setSamples(undefined)
    }
    track.onerror = () => {
      setError('这份音频无法播放，请换一份 MP3 或 WAV 文件。')
      setPlaying(null)
    }
    return () => {
      active = false
      if (stem) {
        stem.pause()
        URL.revokeObjectURL(stem.src)
        stem.removeAttribute('src')
      }
      track.onloadedmetadata = null
      track.onerror = null
      track.pause()
      track.removeAttribute('src')
      track.load()
      URL.revokeObjectURL(url)
    }
  }, [file, player, solo])

  useEffect(() => {
    if (player.current) player.current.playbackRate = rate
    if (solo.current) solo.current.playbackRate = rate
  }, [file, rate, player, solo])

  useEffect(() => {
    const track = playing !== 'mix' ? solo.current : player.current
    if (!playing || !track) return
    let id: number
    function refresh() {
      if (!track) return
      if (!expanded && grid && track.currentTime >= grid.end) {
        track.pause()
        onePass.current = false
      } else if (loop && (expanded || !grid) && track.currentTime >= end) track.currentTime = start
      else if (onePass.current && (!grid || expanded) && track.currentTime >= end) {
        track.pause()
        track.currentTime = end
        onePass.current = false
      }
      setTime(track.currentTime)
      id = requestAnimationFrame(refresh)
    }
    id = requestAnimationFrame(refresh)
    return () => cancelAnimationFrame(id)
  }, [playing, start, end, loop, player, grid, expanded, solo])

  useEffect(() => {
    if (grid && !expanded && playing && !player.current?.paused) {
      const slot = Math.floor(((time - grid.start) * grid.bpm) / 30)
      onPosition(Math.min(grid.size - 1, Math.max(0, slot)))
    }
  }, [time, grid, expanded, playing, onPosition, player])

  function open(next: File | null | undefined) {
    if (next === undefined || busy) return
    if (practicing) {
      setError('先回到我的草稿，再导入自己的音频。')
      return
    }
    changeSource(() => {
      stopTab()
      player.current?.pause()
      solo.current?.pause()
      onRead(null)
      setPlaying(null)
      setSamples(null)
      setBuffer(undefined)
      setWave('')
      setError('')
      setTime(0)
      setDuration(0)
      setStart(0)
      setEnd(0)
      setLoop(false)
      loaded.current = 'mix'
      setTarget({ name: 'mix' })
      setFile(next)
    })
  }

  function seek(value: number) {
    if (!player.current) return
    const track = solo.current && !solo.current.paused ? solo.current : player.current
    track.currentTime = value
    if (value < start || value >= end) {
      onePass.current = false
      setLoop(false)
    }
    setError('')
    setTime(value)
  }

  function listen(fromStart = false, { name, pcm }: Audition = expanded ? target : { name: 'mix' }) {
    const track = name === 'mix' ? player.current : solo.current
    if (!track) return
    stopTab()
    const active = solo.current && !solo.current.paused ? solo.current : player.current
    let point = active && !active.paused ? active.currentTime : time
    if (active !== track) active?.pause()
    if (pcm && name !== loaded.current) {
      loaded.current = name
      URL.revokeObjectURL(track.src)
      const data = waveData(pcm.byteLength, 22050)
      new Int16Array(data.buffer, 44).set(pcm)
      track.src = URL.createObjectURL(new Blob([data.buffer], { type: 'audio/wav' }))
    }
    if (grid && !expanded) {
      point = grid.start + (fromStart ? 0 : (grid.current * 30) / grid.bpm)
      if (point >= grid.end) point = Math.max(grid.start, grid.end - 30 / grid.bpm)
    } else if (fromStart || point >= end || (loop && point < start)) point = start
    onePass.current = (expanded || !grid) && point >= start && point < end
    track.currentTime = point
    track.playbackRate = rate
    setTime(point)
    setError('')
    track.play().catch((err) => {
      if (err.name !== 'AbortError') setError('播放失败，请重新选择音频。')
    })
  }

  function toggle(next?: Audition) {
    if (playing && (!next || next.name === playing)) {
      const active = playing === 'mix' ? player.current : solo.current
      active?.pause()
    } else listen(false, next)
  }

  function selectRange(from: number, to: number) {
    if (from === start && to === end) return
    changeSource(() => {
      player.current?.pause()
      solo.current?.pause()
      setStart(from)
      setEnd(to)
      setError('')
      if (from || to !== duration) {
        setTime(from)
        if (player.current) player.current.currentTime = from
        if (solo.current?.src) solo.current.currentTime = from
      }
    })
  }

  function onPause(event: React.SyntheticEvent<HTMLAudioElement>) {
    if (player.current?.paused && solo.current?.paused) {
      setPlaying(null)
      setTime(event.currentTarget.currentTime)
    }
  }

  function onEnded() {
    if (loop && (expanded || !grid)) listen(true)
  }

  function startPractice() {
    stopTab()
    player.current?.pause()
    solo.current?.pause()
    switchMode()
  }

  return (
    <section
      ref={source}
      hidden={!expanded}
      className={drag ? 'tr-panel tr-source tr-drag' : 'tr-panel tr-source'}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        open(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={picker}
        hidden
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
        onChange={(e) => {
          open(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <audio
        ref={player}
        preload="metadata"
        onPlay={() => setPlaying('mix')}
        onPause={onPause}
        onEnded={onEnded}
      />
      <audio ref={solo} onPlay={() => setPlaying(loaded.current)} onPause={onPause} onEnded={onEnded} />
      {!file ? (
        <div className="tr-start">
          <button className="tr-drop" onClick={() => picker.current?.click()}>
            <span>
              <Upload size={24} />
            </span>
            <strong>导入本地音频</strong>
            <small>
              MP3、WAV、FLAC 等 · 最长 20 分钟 / 60 MB
              <br />
              导入后自动分离人声与乐器，再选轨生成六线谱。
            </small>
            <span className="tr-private">
              <LockKeyhole size={13} /> 音频只在本机处理
            </span>
          </button>
          {course ? (
            <button className="tr-action" onClick={startPractice}>
              <AudioLines size={16} /> 回到当前练习
            </button>
          ) : (
            visible && expanded && <SampleLoop begin={startPractice} />
          )}
        </div>
      ) : (
        <>
          <div className="tr-track">
            <FileMusic size={16} />
            <span title={file.name}>{file.name}</span>
            {duration > 0 ? (
              <time>
                {timestamp(time)} <span>/ {timestamp(duration)}</span>
              </time>
            ) : (
              !error && <small>正在读取…</small>
            )}
            {!practicing && !busy && (
              <>
                <button className="tr-reset" onClick={() => picker.current?.click()}>
                  <Upload size={14} /> 更换
                </button>
                <button className="tr-reset" onClick={() => open(null)}>
                  移除
                </button>
              </>
            )}
          </div>
          {duration > 0 && (
            <>
              <div className="tr-player">
                <Waveform
                  wave={wave}
                  time={time}
                  duration={duration}
                  start={start}
                  end={end}
                  locked={busy === 'notes'}
                  loop={loop}
                  seek={seek}
                  select={selectRange}
                />
                <div className="tr-controls">
                  <button className="tr-action tr-primary" onClick={() => toggle()}>
                    {playing ? (
                      <Pause size={14} fill="currentColor" />
                    ) : (
                      <Play size={14} fill="currentColor" />
                    )}
                    {(playing ? '暂停' : '播放') + tracks[playing ?? target.name]}
                  </button>
                  <button
                    className="tr-reset"
                    onClick={() => listen(true)}
                    title={start || end < duration ? '从选段开头播放' : '从头播放'}
                  >
                    <SkipBack size={15} /> 重听
                  </button>
                  <button
                    className="tr-reset"
                    aria-pressed={loop}
                    onClick={() => {
                      if (!loop && (time < start || time >= end)) seek(start)
                      setLoop(!loop)
                    }}
                  >
                    <Repeat size={15} /> {loop ? '循环中' : '循环'}
                  </button>
                  <Select
                    value={rates.indexOf(rate)}
                    options={rates.map((n) => n + '×')}
                    label="音频试听倍速"
                    onChange={(i) => changeRate(rates[i])}
                  />
                </div>
              </div>
              <AnalyzeAudio
                visible={visible}
                samples={samples}
                buffer={buffer}
                file={file}
                listening={expanded ? playing : null}
                onTarget={setTarget}
                audition={toggle}
                whole={start === 0 && end === duration}
                fallback={fallback}
                practice={practicing}
                onBusy={setBusy}
                start={start}
                end={end}
                stopAudio={() => {
                  stopTab()
                  solo.current?.pause()
                  player.current?.pause()
                }}
                reviewing={reviewing}
                onResult={(result) => onRead({ ...result, start, end })}
              />
              {!practicing && course && !busy && (
                <button className="tr-reset" onClick={startPractice}>
                  回到当前练习
                </button>
              )}
              {shortcut &&
                createPortal(
                  <>
                    <button className="tr-action" onClick={() => toggle()}>
                      {playing ? '暂停原音' : grid ? '对照原音' : '播放原音'}
                    </button>
                    {!grid && (start > 0 || end < duration) && (
                      <button className="tr-action" onClick={() => listen(true)}>
                        重听选段
                      </button>
                    )}
                  </>,
                  shortcut
                )}
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="tr-warning">
          {error}
        </p>
      )}
    </section>
  )
}
