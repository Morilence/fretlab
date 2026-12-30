import * as ort from 'onnxruntime-web/webgpu'
import { restoreStems } from './restoreStems'

ort.env.wasm.numThreads = 1
ort.env.webgpu.powerPreference = 'high-performance'
ort.env.logLevel = 'error'
let session: ort.InferenceSession | undefined
let model: Uint8Array | undefined
let gpu = 'gpu' in navigator

type Package = { parts: string[]; size: number }

async function download(url: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        cache: attempt ? 'reload' : 'force-cache',
        signal: AbortSignal.timeout(60000),
      })
      if (response.ok) return await response.arrayBuffer()
    } catch {
      // A stalled part can be retried without discarding the others.
    }
    if (attempt === 2) throw new Error('六轨模型下载中断。请检查网络，点击「自动分轨」重试。')
  }
}

async function load(url: string) {
  const report = (progress: number, phase: string) => self.postMessage({ progress, phase })
  report(0, '正在加载六轨模型与推理引擎 · 首次约 89 MB')
  const manifest: { model: Package; runtime: Package } = JSON.parse(
    new TextDecoder().decode(await download(url + 'manifest.json'))
  )
  const total = manifest.model.size + manifest.runtime.size
  let loaded = 0
  async function unpack({ parts }: Package) {
    const chunks: ArrayBuffer[] = []
    let next = 0
    async function read() {
      while (next < parts.length) {
        const index = next++
        const data = await download(url + parts[index])
        chunks[index] = data
        loaded += data.byteLength
        report(
          Math.floor((9 * loaded) / total),
          '加载模型与引擎 · ' + Math.round(loaded / 1e6) + ' / ' + Math.round(total / 1e6) + ' MB'
        )
      }
    }
    await Promise.all(Array.from({ length: 5 }, read))
    const stream = new Blob(chunks).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer()
  }
  ort.env.wasm.wasmBinary = await unpack(manifest.runtime)
  model = new Uint8Array(await unpack(manifest.model))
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
