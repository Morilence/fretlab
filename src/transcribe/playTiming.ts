import type { VocalTiming } from '../recognize'

type Timing = (VocalTiming | null)[] | undefined
type Attack = { slot: number; at: number; length: number; backing: boolean }

// The next note can anticipate its grid slot. A held note should keep its
// fingering lit even when the editor has no duration long enough to show it.
export function cursorAt(time: number, timing: Timing, first = 0, end = timing?.length ?? Infinity) {
  const grid = Math.floor(time)
  if (!timing) return grid
  for (let i = Math.min(grid + 1, end - 1); i >= first; i--) {
    const note = timing[i]
    if (!note || i + note.shift > time) continue
    if (i >= grid || time < i + note.shift + note.length) return i
    break
  }
  const pending = timing[grid]
  return Math.max(first, pending && grid + pending.shift > time ? grid - 1 : grid)
}

// Use fractional grid slots throughout. Converting to audio seconds only
// when scheduling keeps the same phrasing at every practice speed.
export function playPlan(
  tab: number[][][],
  quarters: boolean[],
  timing: Timing,
  first: number,
  loop: boolean,
  backing: boolean
) {
  const start = loop ? first : first + (timing?.[first]?.shift ?? 0)
  const limit = loop ? first + 8 : tab.length
  const attacks: Attack[] = []
  let end = limit
  for (let slot = first; slot < limit; slot++) {
    if (backing && (slot === first || slot % 8 === 0)) {
      attacks.push({ slot, at: Math.max(start, slot), length: Math.min(6.5, 8 - (slot % 8)), backing: true })
    }
    if (!tab[slot].length) continue
    const note = timing?.[slot]
    const onset = slot + (note?.shift ?? 0)
    const duration = note?.length ?? (quarters[Math.floor(slot / 2)] ? 2 : 1)
    // Keep the bar loop exactly eight slots long, even for a pickup or a
    // note that rings into the next bar. Full playback keeps both intact.
    const at = Math.max(start, onset)
    const length = loop ? Math.max(0.05, Math.min(limit, onset + duration) - at) : duration
    attacks.push({ slot, at, length, backing: false })
    if (!loop) end = Math.max(end, at + length)
  }
  attacks.sort((a, b) => a.at - b.at)
  return { start, end, attacks }
}
