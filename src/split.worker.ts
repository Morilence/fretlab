import * as ort from 'onnxruntime-web/webgpu'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import { restoreStems } from './restoreStems'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
ort.env.webgpu.powerPreference = 'high-performance'
ort.env.logLevel = 'error'
let session: ort.InferenceSession | undefined
let model: Uint8Array | undefined
let gpu = 'gpu' in navigator

async function load(url: string) {
  const report = (progress: number, phase: string) => self.postMessage({ progress, phase })
  report(0, '正在加载六轨模型 · 首次约 89 MB')
  const response = await fetch(url, { cache: 'force-cache' })
  if (!response.ok || !response.body) throw new Error('无法下载六轨模型，请检查网络后重试。')
  const reader = response.body.getReader()
  const bytes = new Uint8Array(89232047)
  let offset = 0
  let last = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes.set(value, offset)
    offset += value.length
    const mb = Math.floor(offset / 1e6)
    if (mb > last) {
      last = mb
      report(Math.floor((9 * offset) / bytes.length), '加载六轨模型 · ' + mb + ' / 89 MB')
    }
  }
  if (offset !== bytes.length) throw new Error('六轨模型不完整，请重试。')
  model = bytes
}

async function create() {
  self.postMessage({ progress: 9, phase: gpu ? '准备 WebGPU 分轨' : '准备 CPU 分轨' })
  session = await ort.InferenceSession.create(model!, {
    executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'],
    graphOptimizationLevel: 'basic',
    enableCpuMemArena: false,
    enableMemPattern: false,
  })
  self.postMessage({ progress: 10, phase: gpu ? 'WebGPU · 首段分轨' : 'CPU · 首段分轨' })
}

self.onmessage = async ({ data }: MessageEvent<{ stereo: Float32Array; url: string }>) => {
  try {
    if (!session) await load(data.url)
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
          : '分轨未能完成。请释放内存后重试，或直接识别原音。',
    })
  }
}
