import * as ort from 'onnxruntime-web/webgpu'
import { loadModel, ModelError } from './splitModel'
import { restoreStems } from './restoreStems'

ort.env.wasm.numThreads = 1
ort.env.webgpu.powerPreference = 'high-performance'
ort.env.logLevel = 'error'
let session: ort.InferenceSession | undefined
let model: Uint8Array | undefined
let gpu = 'gpu' in navigator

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

self.onmessage = async ({ data }: MessageEvent<{ stereo: Float32Array; url: string; bundle?: File }>) => {
  try {
    if (!session) {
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
