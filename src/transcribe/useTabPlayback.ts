import { useEffect, useRef, useState } from 'react'
import { audio } from '../audio'
import { tuning } from './draft'
import { cursorAt, playPlan } from './playTiming'
import type { Score } from './useDraft'

export function useTabPlayback(score: Score) {
  const {
    steps,
    bpm,
    timing,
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
  const [phrasing, setPhrasing] = useState(true)
  const feel = phrasing ? timing : undefined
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

  function pluck(slot: number, at: number, duration: number, gain: number, string?: number) {
    const note = feel?.[slot]
    for (const [s, f] of tab[slot]) {
      if (string && string !== s) continue
      audio.note(tuning[s - 1] + f, at, duration, gain * (note?.gain ?? 1), s, undefined, note?.cents)
    }
  }

  function playTab() {
    stopAll()
    if (playing !== null) return
    audio.unlock()
    const seekable = origin || timing
    const from = loopBar ? first : seekable ? current : 0
    const { start, end, attacks } = playPlan(tab, quarters, feel, from, loopBar, harmony.enabled)
    let previous = audio.now() + 0.03
    let elapsed = start
    let cycle = 0
    let next = 0
    const updateCursor = reviewing ? setReviewPos : setCursor
    function tick() {
      const now = audio.now()
      const seconds = 30 / bpm / playbackRate.current
      elapsed += (now - previous) / seconds
      previous = now
      if (!loopBar && elapsed >= end) {
        setPlaying(null)
        if (seekable) updateCursor(0)
        return
      }
      const time = Math.max(start, elapsed)
      const pass = loopBar ? Math.floor((time - start) / 8) * 8 : 0
      const position = Math.min(
        steps.length - 1,
        cursorAt(time - pass, feel, from, loopBar ? from + 8 : steps.length)
      )
      setPlaying(position)
      if (seekable) updateCursor(position)
      // Resume in the current pass after a background tab stops drawing frames.
      if (pass > cycle) {
        next = 0
        cycle = pass
      }
      while (next < attacks.length) {
        const { slot, at, length, backing } = attacks[next]
        const delay = (cycle + at - elapsed) * seconds
        if (delay > 0.12) break
        if (delay > -seconds) {
          const when = now + delay
          if (backing) {
            const voicing = harmony.voicings[Math.floor(slot / 8)] ?? []
            voicing.forEach(([s, f], i) =>
              audio.note(
                tuning[s - 1] + f,
                when + i * 0.022,
                length * seconds,
                0.42 / Math.sqrt(voicing.length),
                s,
                'acoustic'
              )
            )
          } else pluck(slot, when, length * seconds, 0.84 / Math.sqrt(tab[slot].length))
        }
        next++
        if (loopBar && next === attacks.length) {
          next = 0
          cycle += 8
        }
      }
      animation.current = requestAnimationFrame(tick)
    }
    tick()
  }

  function hear(slot: number, at: number, string?: number) {
    const length = feel?.[slot]?.length ?? (quarters[Math.floor(slot / 2)] ? 2 : 1)
    pluck(slot, at, (length * 30) / bpm / rate, string ? 0.86 : 0.6, string)
  }

  function select(position: number, listen = false, string?: number) {
    if (origin || (listen && !string)) stopAll()
    else stopTab()
    if (reviewing) setReviewPos(position)
    else {
      setCursor(position)
      setAtEnd(false)
    }
    if (listen) {
      audio.unlock()
      hear(position, audio.now(), string)
    }
  }

  function hearLeap(markers: number[]) {
    const target = markers.find((i) => i > current) ?? markers[0]
    let before = target - 1
    while (before > 0 && !tab[before].length) before--
    select(target)
    audio.unlock()
    const start = audio.now()
    const distance = target + (feel?.[target]?.shift ?? 0) - before - (feel?.[before]?.shift ?? 0)
    hear(before, start)
    hear(target, start + (distance * 30) / bpm / rate)
  }
  return {
    player,
    solo,
    rate,
    changeRate,
    loopBar,
    setLoopBar,
    playing,
    phrasing,
    setPhrasing,
    current,
    bar,
    first,
    measure,
    hasSound,
    stopTab,
    stopAll,
    playTab,
    select,
    hearLeap,
  }
}
