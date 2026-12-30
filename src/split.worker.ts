import FFT from 'fft.js'

const rate = 22050,
  size = 2048,
  hop = 512,
  bins = size / 2 + 1
const windowing = Float32Array.from({ length: size }, (_, i) => Math.sin((Math.PI * i) / size))
const fft = new FFT(size)

self.onmessage = ({ data: { samples } }: MessageEvent<{ samples: Float32Array }>) => {
  try {
    const tracks = separate(samples)
    self.postMessage(tracks, { transfer: Object.values(tracks).map((track) => track.buffer) })
  } catch {
    self.postMessage({ error: '分轨失败。缩短选段后再试一次。' })
  }
}

function separate(samples: Float32Array) {
  const count = Math.ceil((samples.length + size) / hop)
  const magnitude = new Float32Array(count * bins)
  const frame = new Float32Array(size)
  const spectrum = new Float32Array(size * 2)
  function analyze(t: number) {
    const start = t * hop - size
    for (let i = 0; i < size; i++) frame[i] = (samples[start + i] || 0) * windowing[i]
    fft.realTransform(spectrum, frame)
  }
  for (let t = 0; t < count; t++) {
    analyze(t)
    for (let b = 0; b < bins; b++) magnitude[t * bins + b] = Math.hypot(spectrum[b * 2], spectrum[b * 2 + 1])
  }

  // Median filtering separates sustained partials (time) from broad attacks (frequency).
  const harmonic = new Float32Array(count * bins)
  const horizontal = new Float32Array(13),
    vertical = new Float32Array(13)
  const salience = new Float32Array(count * bins)
  for (let t = 0; t < count; t++) {
    if (t % 24 === 0) self.postMessage({ progress: 0.1 + (0.55 * t) / count })
    const start = t * bins
    for (let b = 0; b < bins; b++) {
      for (let j = -6; j <= 6; j++) {
        horizontal[j + 6] = magnitude[Math.min(count - 1, Math.max(0, t + j)) * bins + b]
        vertical[j + 6] = magnitude[start + Math.min(bins - 1, Math.max(0, b + j))]
      }
      const h = horizontal.sort()[6],
        p = vertical.sort()[6]
      const weight = (h * h) / (h * h + p * p + 1e-14)
      harmonic[start + b] = weight
      salience[start + b] = magnitude[start + b] * weight
    }
  }
  const melodyBins = traceMelody(salience, count)
  const stems = Array.from({ length: 4 }, () => new Float32Array(samples.length))
  const masks = stems.map(() => new Float32Array(size * 2))
  const restored = new Float32Array(size * 2)
  for (let t = 0; t < count; t++) {
    if (t % 24 === 0) self.postMessage({ progress: 0.65 + (0.35 * t) / count })
    analyze(t)
    const peak = melodyBins[t]
    for (let b = 0; b < bins; b++) {
      const h = harmonic[t * bins + b]
      // Share each frequency bin across the four outputs, including ambiguous partials.
      const low = h / (1 + ((b * rate) / size / 150) ** 10)
      const multiple = Math.max(1, Math.round(b / peak))
      const delta = (b - multiple * peak) / (1.7 + multiple * 0.22)
      const lead = multiple > 10 ? 0 : (h - low) * Math.exp(-delta * delta)
      const parts = [low, lead, h - low - lead, 1 - h]
      for (let j = 0; j < 4; j++) {
        masks[j][2 * b] = spectrum[2 * b] * parts[j]
        masks[j][2 * b + 1] = spectrum[2 * b + 1] * parts[j]
      }
    }
    for (let j = 0; j < 4; j++) {
      fft.completeSpectrum(masks[j])
      fft.inverseTransform(restored, masks[j])
      // Four overlapping sine windows have a constant sum of squares of two.
      for (let i = Math.max(0, size - t * hop); i < Math.min(size, samples.length + size - t * hop); i++) {
        stems[j][t * hop - size + i] += restored[2 * i] * windowing[i] * 0.5
      }
    }
  }
  const [bass, melody, backing, percussion] = stems
  return { bass, melody, backing, percussion }
}

// Follow a strong, continuous upper voice. Harmonics support a candidate only when
// there is energy at its fundamental, so isolated tones don't become subharmonics.
function traceMelody(spec: Float32Array, count: number) {
  const low = 15,
    high = 118
  const previous = new Uint8Array(count * high)
  const score = new Float32Array(high)
  const local = new Float32Array(high)
  let best = low
  for (let t = 0; t < count; t++) {
    const start = t * bins
    let max = 0
    for (let b = low; b < high; b++) {
      const base = spec[start + b]
      local[b] =
        base *
        (1 + Math.min(0.55, ((spec[start + 2 * b] + spec[start + 3 * b] * 0.65) / (base + 1e-6)) * 0.4)) *
        Math.min(1, b / 29) ** 0.6
      max = Math.max(max, local[b])
    }
    let next = low,
      peak = -Infinity
    for (let b = low; b < high; b++) {
      let src = best,
        prior = score[best] - 1.25
      for (let near = Math.max(low, b - 2); near <= Math.min(high - 1, b + 2); near++) {
        const candidate = score[near] - 0.22 * Math.abs(b - near)
        if (candidate > prior) {
          src = near
          prior = candidate
        }
      }
      previous[t * high + b] = src
      local[b] = prior + local[b] / (max + 1e-4)
      if (local[b] > peak) {
        next = b
        peak = local[b]
      }
    }
    score.set(local)
    best = next
  }
  const line = new Float32Array(count)
  for (let t = count - 1; t >= 0; t--) {
    const i = t * bins + best
    const offset =
      (0.5 * (spec[i + 1] - spec[i - 1])) / Math.max(0.00001, 2 * spec[i] - spec[i - 1] - spec[i + 1])
    line[t] = best + Math.max(-0.5, Math.min(0.5, offset))
    best = previous[t * high + best]
  }
  return line
}
