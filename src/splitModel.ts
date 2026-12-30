type Asset = { parts: string[]; size: number }
declare const __STEM_FILES__: { model: Asset; runtime: Asset } | null

const runtimeSize = 28747738
const modelSize = 89232047
const block = 1024 * 1024
const digest = 'de9e26d5c515185952be2f2ddf9d83dd1669b7b4060c86a485dafa4e9f2ee778'
export class ModelError extends Error {}
type Report = (phase: string, percent?: number, values?: { amount: string }) => void

export async function loadModel(url: string, report: Report, bundle?: File, cacheOnly = false) {
  if (!crypto.subtle) throw new ModelError('secure')
  const cache = await self.caches?.open('fretlab-htdemucs-6s-v1').catch(() => undefined)
  const key = url + digest + '.fretmodel'
  if (!bundle && cache) {
    const cached = await cache.match(key).catch(() => undefined)
    if (cached) {
      report('reading')
      const bytes = await cached.arrayBuffer().catch(() => undefined)
      if (bytes && (await sha256(bytes)) === digest) return unpack(bytes)
      await cache.delete(key).catch(() => false)
    }
  }

  let bytes: ArrayBuffer
  if (bundle) {
    report('checking')
    const invalid = new ModelError('badBundle')
    if (bundle.size !== runtimeSize + modelSize) throw invalid
    bytes = await bundle.arrayBuffer()
    if ((await sha256(bytes)) !== digest) throw invalid
  } else {
    if (cacheOnly || !__STEM_FILES__) throw new ModelError('missing')
    bytes = await download(url, __STEM_FILES__, report, cache)
    if ((await sha256(bytes)) !== digest) throw new ModelError('invalid')
  }
  // The bundle includes executable WASM. Only store and run the pinned build.
  let cached = false
  if (cache) {
    report('saving')
    try {
      await cache.put(key, new Response(bytes))
      cached = true
      // The verified bundle replaces temporary blocks used for interrupted transfers.
      const partial = (await cache.keys()).filter((r) => r.url.startsWith(url) && r.url.endsWith('.bin'))
      await Promise.all(partial.map((r) => cache.delete(r)))
    } catch {
      // Browser storage can be full or disabled. This run can still use the verified bytes.
    }
  }
  if (bundle && !cacheOnly) self.postMessage({ cached })
  return unpack(bytes)
}

function unpack(bytes: ArrayBuffer) {
  return { runtime: bytes.slice(0, runtimeSize), model: new Uint8Array(bytes, runtimeSize) }
}

async function sha256(bytes: ArrayBuffer) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('')
}

async function download(url: string, files: { model: Asset; runtime: Asset }, report: Report, cache?: Cache) {
  const parts = [...files.runtime.parts, ...files.model.parts]
  const chunks: ArrayBuffer[] = []
  const total = files.runtime.size + files.model.size
  let loaded = 0
  let received = 0
  let next = 0
  const started = performance.now()
  let last = started
  const saved = await cache?.keys().catch(() => [])
  function progress() {
    const now = performance.now()
    const speed = received / Math.max(1, now - started)
    const rate = speed >= 1000 ? (speed / 1000).toFixed(1) + ' MB/s' : Math.round(speed) + ' KB/s'
    const amount = (loaded / 1e6).toFixed(1) + ' / ' + (total / 1e6).toFixed(1) + ' MB'
    const detail = received && now - started > 1000 ? rate : ''
    const waiting = now - last > 5000
    report(waiting ? 'waiting' : 'downloadSize', Math.floor((100 * loaded) / total), {
      amount: amount + (detail && !waiting ? ' · ' + detail : ''),
    })
  }

  function advance(size: number, local = false) {
    loaded += size
    if (!local) received += size
    last = performance.now()
  }

  async function read() {
    while (next < parts.length) {
      const index = next++
      const path = url + parts[index]
      const name = parts[index].slice(0, 20)
      if (cache && saved?.some((r) => r.url === path)) {
        const bytes = await cache
          .match(path)
          .then((r) => r?.arrayBuffer())
          .catch(() => undefined)
        if (bytes && (await sha256(bytes)).startsWith(name)) {
          chunks[index] = bytes
          advance(bytes.byteLength, true)
          continue
        }
      }
      const i = index - files.runtime.parts.length
      const size = i < 0 ? files.runtime.size - index * block : files.model.size - i * block
      const bytes = await fetchPart(path, name, Math.min(block, size), advance)
      chunks[index] = bytes
      await cache?.put(path, new Response(bytes)).catch(() => {})
    }
  }

  progress()
  // One queue keeps loading weights while slow runtime blocks finish.
  const timer = setInterval(progress, 400)
  try {
    await Promise.all(Array.from({ length: 8 }, read))
  } finally {
    clearInterval(timer)
  }
  report('unpack')
  const boundary = files.runtime.parts.length
  const decompress = (parts: ArrayBuffer[]) =>
    new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))
  const bytes = new Uint8Array(runtimeSize + modelSize)
  let offset = 0
  for (const group of [chunks.slice(0, boundary), chunks.slice(boundary)]) {
    const reader = decompress(group).getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes.set(value, offset)
      offset += value.byteLength
    }
  }
  return bytes.buffer
}

async function fetchPart(url: string, hash: string, size: number, advance: (size: number) => void) {
  const bytes = new Uint8Array(size)
  let offset = 0
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController()
    const expire = () => controller.abort()
    let timer = setTimeout(expire, 30000)
    try {
      const response = await fetch(url, {
        cache: attempt ? 'reload' : 'force-cache',
        headers: offset ? { Range: 'bytes=' + offset + '-' } : undefined,
        signal: controller.signal,
      })
      // Some servers ignore Range and send a full 200 response instead.
      if (offset && response.status !== 206) {
        advance(-offset)
        offset = 0
      }
      if (!response.ok || !response.body) continue
      const reader = response.body.getReader()
      while (offset < size) {
        const { value, done } = await reader.read()
        if (done) break
        clearTimeout(timer)
        timer = setTimeout(expire, 30000)
        bytes.set(value, offset)
        offset += value.byteLength
        advance(value.byteLength)
      }
      if (offset === size) {
        if ((await sha256(bytes.buffer)).startsWith(hash)) return bytes.buffer
        advance(-offset)
        offset = 0
      }
    } catch {
      // Resume the remaining bytes after a disconnect or a stalled transfer.
    } finally {
      clearTimeout(timer)
    }
  }
  throw new ModelError('disconnected')
}
