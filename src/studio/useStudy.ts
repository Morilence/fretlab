import { useEffect, useMemo, useRef, useState } from 'react'
import type { Spot } from '../Board'
import { audio } from '../audio'
import { pitch, read, save, scales, spell, strings, useSaved, useTransport } from '../music'
import { useFeedback } from '../useFeedback'
import { makeStudy } from './study'

export type Study = ReturnType<typeof useStudy>
export type Choice = { root: number; mode: number }
// A detour to a lesson or jam unmounts Studio. Keep the unfinished run in this tab only.
let coachSession: { root: number; mode: number; cursor: number; misses: number } | undefined

export function useStudy() {
  const [root, setRoot] = useState(() => coachSession?.root ?? read('root', 9))
  const [mode, setMode] = useState(() => coachSession?.mode ?? read('mode', 0))
  const [numbered, number] = useSaved('numbered', false)
  const [bpm, tempo] = useSaved('practice.tempo', 88)
  const [speed, rate] = useSaved('practice.speed', 1)
  const [clickTrack, metronome] = useSaved('practice.click', false)
  const [loop, repeat] = useSaved('practice.loop', false)
  const [coach, follow] = useState(() => !!coachSession)
  const [misses, miss] = useState(() => coachSession?.misses ?? 0)
  const [feedback, say] = useFeedback('studio')
  const [cursor, move] = useState(() => coachSession?.cursor ?? 0)
  const [spot, highlight] = useState<Spot>()
  const [offset, seek] = useState(0)
  const [finished, end] = useState(false)
  useEffect(() => {
    coachSession = coach && !finished ? { root, mode, cursor, misses } : undefined
  }, [coach, finished, root, mode, cursor, misses])
  const t = useTransport()
  const { groups, positions, frets, chords, chord } = useMemo(() => makeStudy(root, mode), [root, mode])
  const timing = useRef({ bpm, speed, clickTrack })
  timing.current = { bpm, speed, clickTrack }
  const len = groups.length
  const at = t.playing ? (offset + t.pos) % len : cursor
  const target = coach && !finished ? groups[at][0] : undefined
  const active =
    spot && !t.playing ? [spot] : coach && finished ? [] : groups[at].map(([s, f]) => ({ s: s - 1, f }))
  const offScore = spot && !groups[at].some(([s, f]) => s === spot.s + 1 && f === spot.f)
  const touched = !t.playing && !coach && !finished && spot
  const midi = touched ? strings[touched.s] + touched.f : undefined
  const effectiveBpm = bpm * speed
  const pause = () => {
    if (t.playing) {
      t.stop()
      move(at)
    }
  }
  function studyPitch(midi: number) {
    const step = (midi - root) % 12
    return pitch(midi, mode !== 13 && scales[mode].steps.includes(step) ? spell(root, step) : undefined)
  }
  const delay = () => 30 / timing.current.bpm / timing.current.speed
  function pluck(i: number, time: number) {
    groups[i].forEach(([s, f], j) =>
      audio.note(
        strings[s - 1] + f,
        time + j * 0.016,
        delay() * (groups[i].length > 1 ? 2.1 : 1.65),
        groups[i].length > 1 ? 0.47 : 0.86,
        s
      )
    )
  }
  function start(from: number, cycle = loop) {
    highlight(undefined)
    end(false)
    seek(from)
    move(from)
    say('')
    t.start(
      cycle ? len : len - from,
      delay,
      (i, time) => {
        const idx = (from + i) % len
        if (timing.current.clickTrack && idx % 2 === 0) audio.drum(idx % 8 ? 'click' : 'accent', time, 0.52)
        pluck(idx, time)
      },
      cycle,
      () => {
        move(len - 1)
        end(true)
      }
    )
  }
  function stop(i = 0) {
    t.stop()
    move(i)
    highlight(undefined)
    end(false)
    say('')
  }
  function go(i: number, listen = true) {
    if (coach) {
      const [s, f] = groups[i][0]
      const sound = strings[s - 1] + f
      audio.pluck(sound, s)
      if (finished) highlight({ s: s - 1, f })
      else say(i === at ? 'listenFirst' : 'hearNote', { n: i + 1, note: studyPitch(sound) })
      return
    }
    if (t.playing && !listen) start(i)
    else {
      stop(i)
      if (listen) {
        const group = groups[i]
        if (group.length === 1) {
          const [[s, f]] = group
          highlight({ s: s - 1, f })
          audio.pluck(strings[s - 1] + f, s)
        } else pluck(i, audio.now() + 0.02)
      }
    }
  }
  function playNote(note: Spot) {
    if (coach && finished) {
      highlight(note)
      return
    }
    if (target) {
      const [s, f] = target
      if (note.f !== f || note.s !== s - 1) {
        miss(misses + 1)
        const expected = strings[s - 1] + f
        const given = strings[note.s] + note.f
        const actual = studyPitch(given)
        if (given === expected) say('pitchMatch')
        else if (note.s !== s - 1) say('wrongString', { from: note.s + 1, to: s, note: actual })
        else say(given < expected ? 'low' : 'high', { note: actual, count: Math.abs(given - expected) })
      } else if (at === len - 1) {
        end(true)
        say(misses ? 'corrected' : 'perfect', { n: len, misses })
      } else {
        move(at + 1)
        say('')
      }
      return
    }
    if (t.playing) t.stop()
    const found = groups.findIndex((g) => g.some(([s, f]) => s === note.s + 1 && f === note.f))
    move(found >= 0 ? found : at)
    highlight(note)
    end(false)
    say('')
  }
  function choose(choice: Choice) {
    stop()
    follow(false)
    setMode(choice.mode)
    setRoot(choice.root)
    save('mode', choice.mode)
    save('root', choice.root)
  }
  const startCoach = () => {
    stop()
    miss(0)
    follow(true)
  }
  return {
    playing: t.playing,
    root,
    mode,
    numbered,
    number,
    bpm,
    tempo,
    speed,
    rate,
    clickTrack,
    metronome,
    loop,
    repeat,
    coach,
    follow,
    feedback,
    finished,
    groups,
    positions,
    frets,
    chords,
    chord,
    len,
    at,
    target,
    active,
    offScore,
    touched,
    midi,
    effectiveBpm,
    pause,
    studyPitch,
    start,
    stop,
    go,
    playNote,
    startCoach,
    choose,
  }
}
