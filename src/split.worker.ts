import * as ort from 'onnxruntime-web/webgpu'
import { loadModel } from './splitModel'
import { restoreStems } from './restoreStems'

ort.env.wasm.numThreads = 1
ort.env.webgpu.powerPreference = 'high-performance'
ort.env.logLevel = 'error'
let session: ort.InferenceSession | undefined
let model: Uint8Array | undefined
let gpu = 'gpu' in navigator

async function create() {
  self.postMessage({ stage: 'setup', progress: -1, phase: gpu ? '启动 WebGPU' : '启动 CPU 引擎' })
  session = await ort.InferenceSession.create(model!, {
    executionProviders: gpu ? ['webgpu'] : ['wasm'],
    graphOptimizationLevel: 'basic',
    enableCpuMemArena: false,
    enableMemPattern: false,
  })
  self.postMessage({ progress: 0, phase: gpu ? 'WebGPU · 首段分轨' : 'CPU · 首段分轨' })
}

self.onmessage = async ({ data }: MessageEvent<{ stereo: Float32Array; url: string; bundle?: File }>) => {
  try {
    if (!session) {
      const { runtime, model: weights } = await loadModel(
        data.url,
        (phase, progress) =>
          self.postMessage({
            stage: progress === undefined ? 'setup' : 'download',
            phase,
            progress: progress ?? -1,
          }),
        data.bundle
      ).catch((error) => {
        if (error instanceof Error && error.message.includes('六轨模型')) throw error
        throw new Error('六轨模型读取失败。请重新分轨或加载本地模型包。', { cause: error })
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
      console.warn('WebGPU 分轨不可用，改用 CPU', error)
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
      error:
        e instanceof Error && e.message.includes('六轨模型')
          ? e.message
          : '本机分轨未完成。请重试，或直接识别原音。',
    })
  }
}
