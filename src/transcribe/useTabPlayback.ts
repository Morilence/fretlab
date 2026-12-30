import { useEffect, useRef, useState } from 'react'
import { audio } from '../audio'
import { tuning } from './draft'
import type { Score } from './useDraft'
export function useTabPlayback(score: Score) {
  const {
    steps,
    bpm,
    reading,
    reviewPos,
    setReviewPos,
    reviewing,
    cursor,
    setCursor,
    origin,
    harmony,
    quarters,
    setAtEnd,
    tab,
    hasNotes,
  } = score
  const player = useRef<HTMLAudioElement>(null)
  const solo = useRef<HTMLAudioElement>(null)
  const [rate, setRate] = useState(1)
  const playbackRate = useRef(1)
  const [loopBar, setLoopBar] = useState(false)
  const [playing, setPlaying] = useState<number | null>(null)
  const [following, setFollowing] = useState(false)
  const animation = useRef(0)
  const current = playing ?? (reviewing ? Math.min(reviewPos, steps.length - 1) : cursor)
  const bar = Math.floor(current / 8)
  const first = bar * 8
  const measure = steps.slice(first, first + 8)
  const hasSound = loopBar ? measure.some((step) => step.some((note) => note !== null)) : hasNotes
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

  function changeRate(value: number) {
    playbackRate.current = value
    setRate(value)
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
  return {
    player,
    solo,
    rate,
    changeRate,
    loopBar,
    setLoopBar,
    playing,
    following,
    current,
    bar,
    first,
    measure,
    hasSound,
    stopTab,
    stopAll,
    hearSinging,
    playTab,
    select,
    hearLeap,
  }
}
