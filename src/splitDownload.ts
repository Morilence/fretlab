type Part = { hash: string; start: number | null; size: number }
export type StemFiles = { source: string; model: (Part | string)[]; runtime: Part }
export type Report = (phase: string, percent?: number, values?: { amount: string }) => void
type Pool = { urls: string[]; preferred?: string; probe?: Part }
const wasm = 'onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm'
const pages = 'pages'

export async function sha256(bytes: ArrayBuffer) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('')
}

export async function download(url: string, files: StemFiles, size: number, report: Report, cache?: Cache) {
  const weights: Pool = {
    urls: [pages, files.source, files.source.replace('huggingface.co', 'hf-mirror.com')],
  }
  const engine: Pool = {
    urls: [pages, 'https://cdn.jsdelivr.net/npm/' + wasm, 'https://unpkg.com/' + wasm],
  }
  const saved = new Set((await cache?.keys().catch(() => []))?.map((entry) => entry.url))
  const result = new Uint8Array(size)
  const started = performance.now()
  let last = started
  let loaded = 0
  let received = 0

  function progress() {
    const now = performance.now()
    const speed = received / Math.max(1, now - started)
    const rate = speed >= 1000 ? (speed / 1000).toFixed(1) + ' MB/s' : Math.round(speed) + ' KB/s'
    const amount = (loaded / 1e6).toFixed(1) + ' / ' + (size / 1e6).toFixed(1) + ' MB'
    const waiting = now - last > 5000
    const detail = received && !waiting && now - started > 1000 ? ' · ' + rate : ''
    report(waiting ? 'waiting' : 'downloadSize', Math.min(99, Math.floor((100 * loaded) / size)), {
      amount: amount + detail,
    })
  }

  async function load(part: Part, offset: number, pool: Pool) {
    const path = url + part.hash.slice(0, 20) + '.bin'
    if (cache && saved.has(path)) {
      const bytes = await cache
        .match(path)
        .then((r) => r?.arrayBuffer())
        .catch(() => undefined)
      if (bytes && (await sha256(bytes)) === part.hash) {
        result.set(new Uint8Array(bytes), offset)
        loaded += part.size
        return
      }
    }

    // Count each position once, even if two mirrors overlap or a retry starts over.
    let high = 0
    const bytes = await fastest(pool, path, part, (position) => {
      last = performance.now()
      if (position <= high) return
      received += position - high
      loaded += position - high
      high = position
    })
    result.set(bytes, offset)
    await cache?.put(path, new Response(bytes)).catch(() => {})
  }

  async function model() {
    let offset = files.runtime.size
    const queue: { part: Part; offset: number }[] = []
    for (const item of files.model) {
      if (typeof item === 'string') {
        const patch = Uint8Array.from(atob(item), (c) => c.charCodeAt(0))
        const stream = new Blob([patch]).stream().pipeThrough(new DecompressionStream('gzip'))
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
        result.set(bytes, offset)
        loaded += bytes.length
        offset += bytes.length
      } else {
        queue.push({ part: item, offset })
        offset += item.size
      }
    }
    async function read(probe = false) {
      while (queue.length) {
        const { part, offset } = queue.shift()!
        await load(part, offset, weights)
        if (probe && weights.preferred) break
      }
    }
    // Only the first uncached part needs to probe every source.
    await read(true)
    await Promise.all(Array.from({ length: 6 }, () => read()))
  }

  progress()
  const timer = setInterval(progress, 400)
  try {
    await Promise.all([model(), load(files.runtime, 0, engine)])
    report('unpack')
    return result.buffer
  } finally {
    clearInterval(timer)
  }
}

// The first *verified* part picks a source. Later parts only start backups
// on slow reads or errors. Never sacrifice a slow but working connection.
async function fastest(pool: Pool, path: string, part: Part, progress: (n: number) => void) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const preferred = pool.preferred
    const stop = new AbortController()
    let startBackups!: () => void
    const standby = new Promise<void>((resolve) => {
      startBackups = resolve
    })
    // Parallel ranges share the same bandwidth. Probe a congested route
    // once, while allowing any failed request to switch immediately.
    function slow() {
      if (!preferred || pool.probe) return
      pool.probe = part
      startBackups()
    }
    const requests = pool.urls.map(async (source) => {
      if (preferred && preferred !== source) await standby
      stop.signal.throwIfAborted()
      const local = source === pages
      try {
        const bytes = await readPart(local ? path : source, part, local, stop.signal, progress, slow)
        if (pool.preferred === preferred || source !== preferred) pool.preferred = source
        return bytes
      } catch (error) {
        if (preferred === source) startBackups()
        throw error
      }
    })
    try {
      return await Promise.any(requests)
    } catch {
      pool.preferred = undefined
    } finally {
      if (pool.probe === part) pool.probe = undefined
      stop.abort()
      startBackups()
    }
  }
  throw new Error('No verified download')
}

async function readPart(
  url: string,
  part: Part,
  gzip: boolean,
  stop: AbortSignal,
  progress: (position: number) => void,
  slow: () => void
) {
  const controller = new AbortController()
  const signal = AbortSignal.any([stop, controller.signal])
  let loaded = 0
  let previous = 0
  let last = performance.now()
  const timer = setInterval(() => {
    if (loaded - previous < 512 * 1024) slow()
    if (performance.now() - last >= 30000) controller.abort()
    previous = loaded
  }, 8000)
  try {
    const range = !gzip && part.start !== null ? 'bytes=' + part.start + '-' + (part.start + part.size - 1) : null
    const response = await fetch(url, {
      signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: range ? { Range: range } : undefined,
    })
    // Never consume the 136 MB upstream graph if a mirror ignored Range.
    if (!response.body || response.status !== (range ? 206 : 200)) throw new Error('Unexpected response')
    const stream = gzip ? response.body.pipeThrough(new DecompressionStream('gzip')) : response.body
    const reader = stream.getReader()
    const bytes = new Uint8Array(part.size)
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes.set(value, loaded)
      loaded += value.length
      last = performance.now()
      progress(loaded)
    }
    if (loaded !== part.size || (await sha256(bytes.buffer)) !== part.hash) throw new Error('Invalid part')
    signal.throwIfAborted()
    return bytes
  } finally {
    clearInterval(timer)
    controller.abort()
  }
}
