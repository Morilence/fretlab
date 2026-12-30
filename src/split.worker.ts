import * as ort from 'onnxruntime-web/webgpu'
import { loadModel, ModelError } from './splitModel'
import { restoreStems } from './restoreStems'
import { vocalMelody } from './vocalMelody'
import { vocalNotes } from './vocal'
import pitchModel from './swift-f0-0.3.0.onnx?url'

ort.env.wasm.numThreads = 1
ort.env.webgpu.powerPreference = 'high-performance'
ort.env.logLevel = 'error'
let session: ort.InferenceSession | undefined
let model: Uint8Array | undefined
let gpu = 'gpu' in navigator
let pitchSession: ort.InferenceSession | undefined

type Request = { url: string; bundle?: File } & ({ stereo: Float32Array } | { samples: Float32Array })

async function sing(samples: Float32Array, url: string, bundle?: File) {
  self.postMessage({ progress: 0, phase: 'vocalPitch' })
  try {
    if (!pitchSession) {
      if (!model) {
        // The 45 s idle timeout may have expired. Reuse verified local bytes
        // only. Never redownload the separator just to read a vocal stem.
        const loaded = await loadModel(url, () => {}, bundle, true)
        ort.env.wasm.wasmBinary = loaded.runtime
        model = loaded.model
      }
      pitchSession = await ort.InferenceSession.create(pitchModel, { executionProviders: ['wasm'] })
    }
    const scalar = (n: number) => new ort.Tensor('float32', Float32Array.of(n), [])
    const fmin = scalar(64)
    const fmax = scalar(1060)
    const notes = await vocalMelody(
      samples,
      async (input) => {
        const audio = new ort.Tensor('float32', input, [1, input.length])
        const result = await pitchSession!.run({ audio, fmin, fmax })
        return {
          pitch: result.pitch.data as Float32Array,
          confidence: result.confidence.data as Float32Array,
        }
      },
      (progress) => self.postMessage({ progress, phase: progress >= 95 ? 'vibrato' : 'vocalPitch' })
    )
    self.postMessage({ notes })
  } catch (error) {
    console.warn('SwiftF0 unavailable, using local autocorrelation', error)
    self.postMessage({ progress: 0, phase: 'compat' })
    self.postMessage({ notes: vocalNotes(samples) })
  }
}

async function create() {
  self.postMessage({ stage: 'setup', progress: -1, phase: gpu ? 'initGPU' : 'initCPU' })
  session = await ort.InferenceSession.create(model!, {
    executionProviders: gpu ? ['webgpu'] : ['wasm'],
    graphOptimizationLevel: 'basic',
    enableCpuMemArena: false,
    enableMemPattern: false,
  })
  self.postMessage({ progress: 0, phase: gpu ? 'firstGPU' : 'firstCPU' })
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    if ('samples' in data) return await sing(data.samples, data.url, data.bundle)
    if (!model) {
      const { runtime, model: weights } = await loadModel(
        data.url,
        (phase, progress, values) =>
          self.postMessage({
            stage: progress === undefined ? 'setup' : 'download',
            phase,
            values,
            progress: progress ?? -1,
          }),
        data.bundle
      ).catch((error) => {
        if (error instanceof ModelError) throw error
        throw new ModelError('loadFailed', { cause: error })
      })
      ort.env.wasm.wasmBinary = runtime
      model = weights
    }
    const mix = new ort.Tensor('float32', data.stereo, [1, 2, 343980])
    let result: ort.InferenceSession.OnnxValueMapType
    try {
      if (!session) await create()
      result = await session!.run({ mix })
    } catch (error) {
      if (!gpu || !model) throw error
      console.warn('WebGPU unavailable, switching to CPU', error)
      await session?.release()
      gpu = false
      await create()
      result = await session!.run({ mix })
    }
    const channels = restoreStems(
      result.spectrogram.data as Float32Array,
      result.waveform.data as Float32Array
    )
    result.spectrogram.dispose()
    result.waveform.dispose()
    mix.dispose()
    // Filter before decimation. Only the mono monitoring and transcription
    // buffers leave this worker, never the large complex spectra.
    const pcm = channels.map((ch) => {
      const out = new Float32Array(ch.length / 2)
      for (let i = 0; i < out.length; i++) {
        const j = i * 2
        out[i] =
          (6 * ch[j] + 4 * ((ch[j - 1] ?? 0) + (ch[j + 1] ?? 0)) + (ch[j - 2] ?? 0) + (ch[j + 2] ?? 0)) / 16
      }
      return out
    })
    self.postMessage(
      { channels: pcm, backend: gpu ? 'WebGPU' : 'CPU' },
      { transfer: pcm.map((ch) => ch.buffer) }
    )
  } catch (e) {
    console.error(e)
    self.postMessage({
      error: e instanceof ModelError ? e.message : 'incomplete',
    })
  }
}
