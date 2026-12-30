import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { audio, type GuitarKind } from './audio'

export const GuitarContext = createContext<GuitarKind>('acoustic')
export const strings = [64, 59, 55, 50, 45, 40]
export const echoFrets = [0, 1, 3, 5, 6, 8]
// A short downstroke separates adjacent strings without changing the written beat.
export const strumDelay = 0.024
export const names = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export const degrees = ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7']
export const pitch = (midi: number, name = names[midi % 12]) =>
  name + (Math.round((midi - names.indexOf(name[0])) / 12) - 1)
export const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)
export const pad = (n: number) => String(n).padStart(2, '0')
export const dayKey = (d = new Date()) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
export const shiftDate = (offset: number) => {
  const day = new Date()
  day.setDate(day.getDate() + offset)
  return day
}
export const scales = [
  { name: '小调五声音阶', steps: [0, 3, 5, 7, 10] },
  { name: '大调五声音阶', steps: [0, 2, 4, 7, 9] },
  { name: '自然大调', steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: '自然小调', steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: '布鲁斯音阶', steps: [0, 3, 5, 6, 7, 10] },
  { name: '多利亚调式', steps: [0, 2, 3, 5, 7, 9, 10] },
  { name: '混合利底亚调式', steps: [0, 2, 4, 5, 7, 9, 10] },
  { name: '和声小调', steps: [0, 2, 3, 5, 7, 8, 11] },
  { name: '大三和弦', steps: [0, 4, 7] },
  { name: '小三和弦', steps: [0, 3, 7] },
  { name: '属七和弦', steps: [0, 4, 7, 10] },
  { name: '大七和弦', steps: [0, 4, 7, 11] },
  { name: '小七和弦', steps: [0, 3, 7, 10] },
  { name: '全部音符', steps: degrees.map((_, i) => i) },
]

// Spell the note according to its scale degree, including keys such as F♯ major.
export function spell(root: number, step: number, tonic = names[root]) {
  const letter = 'CDEFGAB'[('CDEFGAB'.indexOf(tonic[0]) + Number(degrees[step].at(-1)) - 1) % 7]
  const offset = ((root + step - names.indexOf(letter) + 18) % 12) - 6
  return letter + (offset > 0 ? '♯' : '♭').repeat(Math.abs(offset))
}

export function read<T>(key: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem('fretlab.' + key) ?? 'null') ?? initial
  } catch {
    return initial
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('fretlab.' + key, JSON.stringify(value))
  } catch {
    /* private browser */
  }
}
export function useSaved<T>(key: string, initial: T, persist = true) {
  const [value, set] = useState(() => (persist ? read(key, initial) : initial))
  useEffect(() => {
    if (persist) save(key, value)
  }, [key, value, persist])
  return [value, set] as const
}

export function touchPractice() {
  window.dispatchEvent(new Event('practice'))
}

// A short lookahead keeps sound on the audio clock and UI changes on the beat.
export function useTransport() {
  const [{ pos, step }, setPosition] = useState({ pos: -1, step: -1 })
  const pending = useRef(new Set<number>())
  const stop = useCallback(() => {
    pending.current.forEach((id) => window.clearTimeout(id))
    pending.current.clear()
    audio.stop()
    setPosition({ pos: -1, step: -1 })
  }, [])
  useEffect(() => stop, [stop])
  function start(
    length: number,
    seconds: number | (() => number),
    play: (index: number, at: number, step: number) => void,
    loop = false,
    finish?: () => void
  ) {
    stop()
    audio.unlock()
    touchPractice()
    let next = audio.now() + 0.08
    let i = 0
    setPosition({ pos: 0, step: 0 })
    function schedule(action: () => void, delay: number) {
      const id = window.setTimeout(() => {
        pending.current.delete(id)
        action()
      }, delay)
      pending.current.add(id)
    }
    function tick() {
      const now = audio.now()
      if (next < now - 0.12) next = now + 0.04
      while (next < now + 0.16) {
        // The absolute step keeps a count-in and subsequent loops on one audio clock.
        const currentStep = i
        const index = currentStep % length
        if (!loop && i >= length) {
          schedule(
            () => {
              setPosition({ pos: -1, step: -1 })
              finish?.()
            },
            (next - now) * 1000
          )
          return
        }
        play(index, next, currentStep)
        schedule(
          () => {
            setPosition({ pos: index, step: currentStep })
            if (index === 0) touchPractice()
          },
          (next - now) * 1000
        )
        next += typeof seconds === 'function' ? seconds() : seconds
        i++
      }
      schedule(tick, 40)
    }
    tick()
  }
  return { pos, step, playing: pos >= 0, start, stop }
}

export function strum(
  notes: number[],
  at = audio.now() + 0.04,
  duration = 2,
  level = 0.65,
  spread = 0.026,
  guitar?: GuitarKind
) {
  notes.forEach((n, i) => audio.note(n, at + spread * i, duration, level, undefined, guitar))
}
