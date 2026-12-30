import type { Detection, RecognitionMessage } from './recognize'
import { beatEnvelope, detectTempo } from './tempo'

export const tracks = {
  mix: '原音',
  melody: '旋律',
  backing: '伴奏',
  bass: '低音',
  percussion: '打击',
} as const
export type Track = keyof typeof tracks
export type Stems = Record<Exclude<Track, 'mix'>, Float32Array>
export type Analysis = { notes: Detection[]; track: Track; tempo: ReturnType<typeof detectTempo> }
export type Mode = 'auto' | 'split' | 'track'

const rate = 22050

export async function analyzeAudio(
  mode: Mode,
  mix: Float32Array,
  side: Float32Array | undefined,
  stems: Stems | null,
  track: Track,
  fallback: number,
  signal: AbortSignal,
  progress: (phase: string, percent: number) => void
): Promise<Analysis | Stems> {
  const source = track === 'mix' || !stems ? mix : stems[track]
  if (!source.some((v) => Math.abs(v) > 0.0001))
    throw new Error('这段没有明显的声音，请更换音轨或重设 A 和 B。')
  const notes: Detection[] = []
  const levels: number[] = []
  const stride = (mix.length <= 30 * rate ? 30 : 25) * rate
  const count = Math.ceil(mix.length / stride)
  const split = mode !== 'track'
  const output = mode === 'split' ? ({} as Stems) : null
  let separator: Worker | undefined
  let predictor: Worker | undefined
  try {
    if (split) separator = new Worker(new URL('./split.worker.ts', import.meta.url), { type: 'module' })
    for (let i = 0; i < count; i++) {
      // Extra context lets the model hear notes on both sides of a cut.
      const start = i * stride
      const end = Math.min(start + stride, mix.length)
      const from = Math.max(0, start - 1.5 * rate)
      const to = Math.min(mix.length, end + 1.5 * rate)
      const title = count > 1 ? `第 ${i + 1} / ${count} 段 · ` : ''
      function report(phase: string, part: number) {
        progress(title + phase, Math.floor((100 * (start + part * (end - start))) / mix.length))
      }
      const weight = output ? 1 : split ? 0.35 : 0
      let separated: Stems | undefined
      if (separator) {
        report('本机分轨', 0)
        separated = await processClip<Stems>(
          separator,
          mix.slice(from, to),
          side?.slice(from, to),
          false,
          signal,
          (value) => report('本机分轨', value * weight)
        )
        if (output) {
          for (const key of Object.keys(separated) as (keyof Stems)[]) {
            output[key] ??= new Float32Array(mix.length)
            output[key].set(separated[key].subarray(start - from, end - from), start)
          }
          continue
        }
      }
      const pulse = separated
        ? separated.percussion.subarray(start - from, end - from)
        : (stems?.percussion ?? mix).subarray(start, end)
      levels.push(...beatEnvelope(pulse))
      predictor ??= new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
      const { notes: clip } = await processClip<{ notes: Detection[] }>(
        predictor,
        separated?.melody ?? source.slice(from, to),
        undefined,
        track === 'bass',
        signal,
        (value, phase) => report(phase || '识别音高', weight + ((1 - weight) * value) / 100)
      )
      joinNotes(notes, clip, from / rate, start / rate, end / rate)
    }
    if (output) return output
    if (!notes.length) throw new Error('没找到清晰的音高。试试识别原音，或选择人声和鼓点较少的一段。')
    progress('对齐节拍与指法', 100)
    return { notes, track: split ? 'melody' : track, tempo: detectTempo(levels, notes, fallback) }
  } finally {
    separator?.terminate()
    predictor?.terminate()
  }
}

// Basic Pitch can return attacks out of order. Keep a short overlap even
// after inference: the same onset can shift to either side of the cut.
function joinNotes(notes: Detection[], clip: Detection[], from: number, start: number, end: number) {
  const overlap = 0.055
  let first = notes.length
  while (first && notes[first - 1].startTimeSeconds >= start - overlap) first--
  const tail = notes.splice(first)
  for (const note of clip) {
    note.startTimeSeconds += from
    if (note.startTimeSeconds < start - overlap || note.startTimeSeconds >= end + overlap) continue
    const match =
      note.startTimeSeconds <= start + overlap &&
      tail.find(
        (other) =>
          other.pitchMidi === note.pitchMidi &&
          Math.abs(note.startTimeSeconds - other.startTimeSeconds) <= 2 * overlap
      )
    if (match) {
      if (match.amplitude < note.amplitude) Object.assign(match, note)
    } else notes.push(note)
  }
  notes.push(...tail)
  notes.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
}

function processClip<T extends Stems | { notes: Detection[] }>(
  worker: Worker,
  samples: Float32Array,
  side: Float32Array | undefined,
  bass: boolean,
  signal: AbortSignal,
  progress: (value: number, phase?: string) => void
) {
  let abort: () => void
  return new Promise<T>((resolve, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort)
    worker.onerror = () => reject(new Error('分析引擎加载失败。请检查网络后重试。'))
    worker.onmessage = ({ data }: MessageEvent<RecognitionMessage | Stems>) => {
      if ('progress' in data) progress(data.progress, data.phase)
      else if ('error' in data) reject(new Error(data.error))
      else resolve(data as T)
    }
    worker.postMessage({ samples, side, bass }, side ? [samples.buffer, side.buffer] : [samples.buffer])
  }).finally(() => signal.removeEventListener('abort', abort))
}
