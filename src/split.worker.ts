import * as ort from 'onnxruntime-web/webgpu'
import { restoreStems } from './restoreStems'

ort.env.wasm.numThreads = 1
ort.env.webgpu.powerPreference = 'high-performance'
ort.env.logLevel = 'error'
let session: ort.InferenceSession | undefined
let model: Uint8Array | undefined
let gpu = 'gpu' in navigator

type Package = { parts: string[]; size: number }

async function download(url: string, advance?: (size: number) => void) {
  for (let attempt = 0; ; attempt++) {
    let received = 0
    const controller = new AbortController()
    const expire = () => controller.abort()
    let timer = setTimeout(expire, 60000)
    try {
      const response = await fetch(url, {
        cache: attempt ? 'reload' : advance ? 'force-cache' : 'no-cache',
        signal: controller.signal,
      })
      if (response.ok && response.body) {
        // A slow connection is fine while it is still delivering bytes.
        const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, target) {
            clearTimeout(timer)
            timer = setTimeout(expire, 60000)
            received += chunk.byteLength
            advance?.(chunk.byteLength)
            target.enqueue(chunk)
          },
        }))
        return await new Response(stream).arrayBuffer()
      }
    } catch {
      advance?.(-received)
    } finally {
      clearTimeout(timer)
    }
    if (attempt === 2) throw new Error('六轨模型下载中断。可重新分轨或加载本地模型包。')
  }
}

async function load(url: string, bundle?: File) {
  const report = (progress: number, phase: string) => self.postMessage({ progress, phase })
  if (bundle) {
    report(1, '正在验证本地六轨模型')
    // The bundle includes executable WebAssembly. Only accept the pinned build.
    const invalid = new Error('六轨模型包不匹配，请选用 HTDemucs-6s-v1.fretmodel。')
    if (bundle.size !== 28747738 + 89232047) throw invalid
    const bytes = await bundle.arrayBuffer()
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const hex = Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('')
    if (hex !== 'de9e26d5c515185952be2f2ddf9d83dd1669b7b4060c86a485dafa4e9f2ee778') throw invalid
    ort.env.wasm.wasmBinary = bytes.slice(0, 28747738)
    model = new Uint8Array(bytes, 28747738)
    return
  }
  report(0, '正在加载六轨模型与推理引擎 · 首次约 89 MB')
  const manifest: { model: Package; runtime: Package } = JSON.parse(
    new TextDecoder().decode(await download(url + 'manifest.json'))
  )
  const total = manifest.model.size + manifest.runtime.size
  let loaded = 0
  let last = 0
  function advance(size: number) {
    loaded += size
    if (Math.abs(loaded - last) < 100000 && loaded !== total) return
    last = loaded
    report(
      Math.floor((9 * loaded) / total),
      '加载模型与引擎 · ' + (loaded / 1e6).toFixed(1) + ' / ' + (total / 1e6).toFixed(1) + ' MB'
    )
  }
  async function unpack({ parts }: Package) {
    const chunks: ArrayBuffer[] = []
    let next = 0
    async function read() {
      while (next < parts.length) {
        const index = next++
        chunks[index] = await download(url + parts[index], advance)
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

self.onmessage = async ({ data }: MessageEvent<{ stereo: Float32Array; url: string; bundle?: File }>) => {
  try {
    if (!session) await load(data.url, data.bundle)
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
