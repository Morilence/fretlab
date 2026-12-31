import { download, sha256, type Report, type StemFiles } from './splitDownload'

declare const __STEM_FILES__: StemFiles | null

const runtimeSize = 28747738
const modelSize = 89232047
const digest = 'de9e26d5c515185952be2f2ddf9d83dd1669b7b4060c86a485dafa4e9f2ee778'
export class ModelError extends Error {}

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
    if (cacheOnly || !__STEM_FILES__?.source) throw new ModelError('missing')
    bytes = await download(url, __STEM_FILES__, runtimeSize + modelSize, report, cache).catch(() => {
      throw new ModelError('disconnected')
    })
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
