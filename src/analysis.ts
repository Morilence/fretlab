import { i18n } from './i18n'
import type { Detection, RecognitionMessage } from './recognize'
import { beatEnvelope, detectTempo } from './tempo'

export const tracks = {
  get vocals() {
    return i18n.t('vocals', { ns: 'analysis' })
  },
  get guitar() {
    return i18n.t('guitar', { ns: 'analysis' })
  },
  get piano() {
    return i18n.t('piano', { ns: 'analysis' })
  },
  get bass() {
    return i18n.t('bass', { ns: 'analysis' })
  },
  get drums() {
    return i18n.t('drums', { ns: 'analysis' })
  },
  get other() {
    return i18n.t('other', { ns: 'analysis' })
  },
  get mix() {
    return i18n.t('mix', { ns: 'analysis' })
  },
} as const
export type Track = keyof typeof tracks
export type Stem = Exclude<Track, 'mix'>
export type Stems = Record<Stem, Int16Array>
export type Analysis = { notes: Detection[]; track: Track; tempo: ReturnType<typeof detectTempo> }
export type ModelStage = 'download' | 'setup'
export type ProgressValues = Record<string, number | string>
type Progress = (phase: string, percent: number, stage?: ModelStage, values?: ProgressValues) => void
export class AnalysisError extends Error {}

// Channel order of the HTDemucs 6s export.
const order: Stem[] = ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano']
const rate = 22050
const frame = 343980
const overlap = 85996
type SplitMessage =
  | { cached: boolean }
  | { progress: number; phase: string; stage?: ModelStage; values?: ProgressValues }
  | { error: string }
  | { channels: Float32Array[]; backend: string }

// A new song can reuse the initialized GPU session without retaining the last recording.
let idle: { worker: Worker; timer: number } | undefined
// Only keep the selected file when the browser couldn't persist the model.
let fallback: File | undefined

function acquireEngine() {
  const worker = idle?.worker ?? new Worker(new URL('./split.worker.ts', import.meta.url), { type: 'module' })
  window.clearTimeout(idle?.timer)
  idle = undefined
  return worker
}

function parkEngine(worker: Worker) {
  worker.onmessage = null
  worker.onerror = null
  idle = { worker, timer: window.setTimeout(releaseEngine, 45000) }
}

// Input is stereo 44.1 kHz. Keep just one model window in flight. For long
// songs, store the six audition tracks as 16-bit mono at the recognizer rate.
export async function separate(buffer: AudioBuffer, signal: AbortSignal, progress: Progress, bundle?: File) {
  const output = {} as Stems
  const size = Math.ceil(buffer.length / 2)
  for (const key of order) output[key] = new Int16Array(size)
  const stride = frame - overlap
  const count = Math.max(1, Math.ceil((buffer.length - overlap) / stride))
  if (bundle) releaseEngine()
  if (idle) progress('reuse', 0)
  const worker = acquireEngine()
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
      worker.onerror = () => reject(new AnalysisError('launchFailed'))
      worker.onmessage = ({ data }: MessageEvent<SplitMessage>) => {
        if ('cached' in data) {
          fallback = data.cached ? undefined : (bundle ?? fallback)
          return
        }
        if ('error' in data) {
          fallback = undefined
          return reject(new AnalysisError(data.error))
        }
        if ('progress' in data) return progress(data.phase, data.progress, data.stage, data.values)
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
        progress('splittingPart', Math.round((100 * index) / count), undefined, {
          backend: data.backend,
          index,
          total: count,
        })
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
  }
  parkEngine(worker)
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
  fallbackBpm: number,
  signal: AbortSignal,
  progress: Progress
): Promise<Analysis> {
  if (!source.some((v) => Math.abs(v) > 0.0001)) throw new AnalysisError('silentTrack')
  const vocal = track === 'vocals'
  let notes: Detection[] = []
  const levels = vocal ? beatEnvelope(pulse) : []
  // Vocal inference windows share one pitch contour. The stem is a private
  // copy, so its buffer can go straight to the warm separation worker.
  const length = source.length
  const stride = vocal ? length : 25 * rate
  const count = Math.ceil(length / stride)
  const predictor = vocal
    ? acquireEngine()
    : new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
  let completed = false
  try {
    for (let i = 0; i < count; i++) {
      const start = i * stride
      const end = Math.min(start + stride, length)
      const from = Math.max(0, start - 1.5 * rate)
      const to = Math.min(length, end + 1.5 * rate)
      if (!vocal) levels.push(...beatEnvelope(pulse.subarray(start, end)))
      const samples = vocal ? source : source.slice(from, to)
      const clip = await new Promise<Detection[]>((resolve, reject) => {
        const abort = () => reject(signal.reason)
        signal.addEventListener('abort', abort)
        predictor.onerror = () => reject(new AnalysisError('engineFailed'))
        predictor.onmessage = ({ data }: MessageEvent<RecognitionMessage>) => {
          if ('progress' in data) {
            progress(
              data.phase || 'pitch',
              Math.floor((100 * start + (end - start) * data.progress) / length),
              undefined,
              count > 1 ? { index: i + 1, total: count } : undefined
            )
            return
          }
          signal.removeEventListener('abort', abort)
          if ('error' in data) reject(new AnalysisError(data.error))
          else resolve(data.notes)
        }
        const request = vocal
          ? { samples, url: new URL('models/htdemucs-6s-v1/', document.baseURI).href, bundle: fallback }
          : { samples, bass: track === 'bass' }
        predictor.postMessage(request, [samples.buffer])
      })
      if (vocal) notes = clip
      else joinNotes(notes, clip, from / rate, start / rate, end / rate)
    }
    if (!notes.length) throw new AnalysisError('noPitches')
    progress('align', 100)
    completed = true
    return { notes, track, tempo: detectTempo(levels, notes, fallbackBpm) }
  } finally {
    if (vocal && completed) parkEngine(predictor)
    else predictor.terminate()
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
