// Mono 16-bit PCM for both practice recordings and isolated track playback.
export function waveData(size: number, rate: number) {
  const data = new DataView(new ArrayBuffer(44 + size))
  data.setUint32(0, 0x52494646)
  data.setUint32(4, 36 + size, true)
  data.setUint32(8, 0x57415645)
  data.setUint32(12, 0x666d7420)
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  data.setUint32(36, 0x64617461)
  data.setUint32(40, size, true)
  return data
}

export function wavePath(samples: Float32Array | Int16Array, bars: number) {
  const peaks = Array.from({ length: bars }, (_, i) => {
    const end = ((i + 1) * samples.length) / bars
    let peak = 0
    for (let x = Math.floor((i * samples.length) / bars); x < end; x++) {
      peak = Math.max(peak, Math.abs(samples[x]))
    }
    return peak
  })
  const max = Math.max(0.01, ...peaks)
  return peaks
    .map((peak, i) => {
      const h = Math.round((peak / max) * 35) + 1
      return `M${i * 4 + 2} ${40 - h}v${2 * h}`
    })
    .join('')
}
