import type { Detection, RecognitionMessage } from './recognize'
import { beatEnvelope, detectTempo } from './tempo'

export const tracks = {
  vocals: '人声',
  guitar: '吉他',
  piano: '钢琴',
  bass: '贝斯',
  drums: '鼓',
  other: '其他',
  mix: '原音',
} as const
export type Track = keyof typeof tracks
export type Stem = Exclude<Track, 'mix'>
export type Stems = Record<Stem, Int16Array>
export type Analysis = { notes: Detection[]; track: Track; tempo: ReturnType<typeof detectTempo> }
export type ModelStage = 'download' | 'setup'
type Progress = (phase: string, percent: number, stage?: ModelStage) => void

// Channel order of the HTDemucs 6s export.
const order: Stem[] = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano']
const rate = 22050
const frame = 343980
const overlap = 85996
type SplitMessage =
  | { cached: boolean }
  | { progress: number; phase: string; stage?: ModelStage }
  | { error: string }
  | { channels: Float32Array[]; backend: string }

// A new song can reuse the initialized GPU session without retaining the last recording.
let idle: { worker: Worker; timer: number } | undefined
// Only keep the selected file when the browser couldn't persist the model.
let fallback: File | undefined

// Input is stereo 44.1 kHz. Keep just one model window in flight. For long
// songs, store the six audition tracks as 16-bit mono at the recognizer rate.
export async function separate(buffer: AudioBuffer, signal: AbortSignal, progress: Progress, bundle?: File) {
  const output = {} as Stems
  const size = Math.ceil(buffer.length / 2)
  for (const key of order) output[key] = new Int16Array(size)
  const stride = frame - overlap
  const count = Math.max(1, Math.ceil((buffer.length - overlap) / stride))
  if (bundle) releaseEngine()
  const worker = idle?.worker ?? new Worker(new URL('./split.worker.ts', import.meta.url), { type: 'module' })
  if (idle) {
    window.clearTimeout(idle.timer)
    idle = undefined
    progress('复用本机引擎 · 首段分轨', 0)
  }
  let abort: () => void
  try {
    await new Promise<void>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort)
      let index = 0
      function send() {
        const stereo = new Float32Array(frame * 2)
        for (let c = 0; c < 2; c++) {
          const channel = buffer.getChannelData(c % buffer.numberOfChannels)
          stereo.set(channel.subarray(index * stride, index * stride + frame), c * frame)
        }
        worker.postMessage(
          {
            stereo,
            url: new URL('models/htdemucs-6s-v1/', document.baseURI).href,
            bundle: index ? undefined : (bundle ?? fallback),
          },
          [stereo.buffer]
        )
      }
      worker.onerror = () => reject(new Error('无法启动分轨引擎。可重试或直接扒原音。'))
      worker.onmessage = ({ data }: MessageEvent<SplitMessage>) => {
        if ('cached' in data) {
          fallback = data.cached ? undefined : (bundle ?? fallback)
          return
        }
        if ('error' in data) {
          fallback = undefined
          return reject(new Error(data.error))
        }
        if ('progress' in data) return progress(data.phase, data.progress, data.stage)
        const start = (index * stride) / 2
        const length = Math.min(frame / 2, size - start)
        for (const [i, key] of order.entries()) {
          const track = output[key]
          const pcm = data.channels[i]
          for (let j = 0; j < length; j++) {
            const weight = index > 0 ? Math.min(1, (2 * j) / overlap) : 1
            const sample = Math.min(1, Math.max(-1, pcm[j])) * 32767
            track[start + j] = Math.round(track[start + j] * (1 - weight) + sample * weight)
          }
        }
        index++
        progress(data.backend + ' · 第 ' + index + ' / ' + count + ' 段', Math.round((100 * index) / count))
        if (index < count) send()
        else resolve()
      }
      send()
    })
  } catch (error) {
    worker.terminate()
    throw error
  } finally {
    signal.removeEventListener('abort', abort!)
    worker.onmessage = null
    worker.onerror = null
  }
  idle = { worker, timer: window.setTimeout(releaseEngine, 45000) }
  return output
}

function releaseEngine() {
  window.clearTimeout(idle?.timer)
  idle?.worker.terminate()
  idle = undefined
}

// Compare active half-second blocks as well as total energy. The model always
// outputs six channels even for a solo. A short solo can be quiet overall.
export function presentTracks(stems: Stems, from: number, to: number) {
  const power = order.map((key) => {
    const samples = stems[key]
    const levels = []
    for (let i = from; i < to; i += rate / 2) {
      let sum = 0
      for (let j = i; j < Math.min(to, i + rate / 2); j++) sum += samples[j] ** 2
      levels.push(sum)
    }
    return levels
  })
  const total = power[0].map((_, i) => power.reduce((sum, levels) => sum + levels[i], 0))
  const peak = Math.max(...total)
  const energy = total.reduce((a, b) => a + b, 0)
  const active = order.filter((_, i) => {
    const levels = power[i]
    const audible = levels.filter((p, j) => p > peak * 0.0005 && p > total[j] * 0.025).length
    return levels.reduce((a, b) => a + b, 0) > energy * 0.008 || audible >= Math.min(3, total.length)
  })
  return active
}

export async function analyzeAudio(
  source: Float32Array,
  pulse: Float32Array,
  track: Track,
  fallback: number,
  signal: AbortSignal,
  progress: Progress
): Promise<Analysis> {
  if (!source.some((v) => Math.abs(v) > 0.0001))
    throw new Error('这段没有明显的声音，请更换音轨或在波形上重新选段。')
  const notes: Detection[] = []
  const levels: number[] = []
  const stride = 25 * rate
  const count = Math.ceil(source.length / stride)
  const predictor =
    track === 'vocals'
      ? new Worker(new URL('./vocal.worker.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
  try {
    for (let i = 0; i < count; i++) {
      const start = i * stride
      const end = Math.min(start + stride, source.length)
      const from = Math.max(0, start - 1.5 * rate)
      const to = Math.min(source.length, end + 1.5 * rate)
      const title = count > 1 ? `第 ${i + 1} / ${count} 段 · ` : ''
      levels.push(...beatEnvelope(pulse.subarray(start, end)))
      const samples = source.slice(from, to)
      const clip = await new Promise<Detection[]>((resolve, reject) => {
        const abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort)
        predictor.onerror = () => reject(new Error('识别引擎加载失败，请检查网络后重试。'))
        predictor.onmessage = ({ data }: MessageEvent<RecognitionMessage>) => {
          if ('progress' in data) {
            progress(
              title + (data.phase || '识别音高'),
              Math.floor((100 * start + (end - start) * data.progress) / source.length)
            )
            return
          }
          signal.removeEventListener('abort', abort)
          if ('error' in data) reject(new Error(data.error))
          else resolve(data.notes)
        }
        predictor.postMessage({ samples, bass: track === 'bass' }, [samples.buffer])
      })
      joinNotes(notes, clip, from / rate, start / rate, end / rate)
    }
    if (!notes.length) throw new Error('这段没有清晰的音高，请换一轨试听或调整选区。')
    progress('对齐节拍与指法', 100)
    return { notes, track, tempo: detectTempo(levels, notes, fallback) }
  } finally {
    predictor.terminate()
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
