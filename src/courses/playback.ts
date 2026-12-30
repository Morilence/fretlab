import { audio } from '../audio'
import { strings, strumDelay, useTransport } from '../music'
import { lessons } from '../lessons'

export function pickStep(index: number, i: number, at: number, rate: number) {
  const { steps, bpm } = lessons[index].demo
  for (const [voice, [s, f]] of steps[i].entries()) {
    // The syncopation sustains across beat three. The tonal-center example keeps a pedal note.
    const sustain = (index === 5 && i === 3) || (index === 21 && i === 6)
    const slots = sustain ? 2 : index === 15 && i % 4 === 0 && s === 5 ? 3 : 1
    const delay = index === 18 ? (voice * strumDelay) / rate : 0
    audio.note(strings[s - 1] + f, at + delay, Math.min(3.8, (slots * 60) / bpm / rate - delay), 0.78, s)
  }
}

export function useLessonPlayback() {
  const { start, stop, playing, pos } = useTransport()

  function play(index: number, rate = 1, loop = false, excerpt?: number[]) {
    const { steps, bpm } = lessons[index].demo
    start(
      excerpt?.length ?? steps.length,
      60 / bpm / rate,
      (i, at) => pickStep(index, excerpt?.[i] ?? i, at, rate),
      loop
    )
  }

  return { play, stop, playing, pos }
}
