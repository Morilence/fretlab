import FFT from 'fft.js'

const rate = 22050,
  size = 2048,
  hop = 512,
  bins = size / 2 + 1
const windowing = Float32Array.from({ length: size }, (_, i) => Math.sin((Math.PI * i) / size))
const bassMask = Float32Array.from({ length: bins }, (_, b) => 1 / (1 + ((b * rate) / size / 147) ** 16))
const fft = new FFT(size)

self.onmessage = ({
  data: { samples, side },
}: MessageEvent<{ samples: Float32Array; side?: Float32Array }>) => {
  try {
    const tracks = separate(samples, side)
    self.postMessage(tracks, { transfer: Object.values(tracks).map((track) => track.buffer) })
  } catch {
    self.postMessage({ error: '分轨失败。缩短选段后再试一次。' })
  }
}

function separate(samples: Float32Array, side?: Float32Array) {
  const count = Math.ceil((samples.length + size) / hop)
  const magnitude = new Float32Array(count * bins)
  const center = side && new Float32Array(count * bins)
  const frame = new Float32Array(size)
  const spectrum = new Float32Array(size * 2)
  function analyze(t: number, input: Float32Array) {
    const start = t * hop - size
    for (let i = 0; i < size; i++) frame[i] = (input[start + i] || 0) * windowing[i]
    fft.realTransform(spectrum, frame)
  }

  for (let t = 0; t < count; t++) {
    const start = t * bins
    analyze(t, samples)
    for (let b = 0; b < bins; b++)
      magnitude[start + b] = Math.sqrt(spectrum[b * 2] ** 2 + spectrum[b * 2 + 1] ** 2)
    if (side && center) {
      // Mid and side have the same gain. A centered voice has little side energy.
      // Keep a floor for panned instruments and reverberant vocals.
      analyze(t, side)
      for (let b = 0; b < bins; b++) {
        const midPower = magnitude[start + b] ** 2
        const sidePower = spectrum[2 * b] ** 2 + spectrum[2 * b + 1] ** 2
        center[start + b] = 0.15 + (0.85 * midPower) / (midPower + 3 * sidePower + 1e-14)
      }
    }
  }

  // Median filtering separates sustained partials (time) from broad attacks (frequency).
  const harmonic = new Float32Array(count * bins)
  const horizontal = new Float32Array(11),
    vertical = new Float32Array(13)
  const salience = new Float32Array(count * bins)
  for (let t = 0; t < count; t++) {
    if (t % 24 === 0) self.postMessage({ progress: 0.1 + (0.55 * t) / count })
    const start = t * bins
    for (let b = 0; b < bins; b++) {
      for (let j = -5; j <= 5; j++) {
        horizontal[j + 5] = magnitude[Math.min(count - 1, Math.max(0, t + j)) * bins + b]
      }
      for (let j = -6; j <= 6; j++) {
        vertical[j + 6] = magnitude[start + Math.min(bins - 1, Math.max(0, b + j))]
      }
      const h = horizontal.sort()[5],
        p = vertical.sort()[6]
      const weight = (h * h) / (h * h + 1.5 * p * p + 1e-14)
      harmonic[start + b] = weight
      salience[start + b] = magnitude[start + b] * weight * (center?.[start + b] ?? 1)
    }
  }
  const melodyBins = traceMelody(salience, count)
  const bass = new Float32Array(samples.length)
  const melody = new Float32Array(samples.length)
  const percussion = new Float32Array(samples.length)
  const backing = new Float32Array(samples.length)
  const stems = [bass, melody, percussion]
  const masks = stems.map(() => new Float32Array(size * 2))
  const restored = new Float32Array(size * 2)
  const parts = new Float32Array(3)
  for (let t = 0; t < count; t++) {
    if (t % 24 === 0) self.postMessage({ progress: 0.65 + (0.35 * t) / count })
    analyze(t, samples)
    const peak = melodyBins[t]
    // Preserve normal timbre but damp unusually strong octaves before transcription.
    const fundamental = partial(salience, t * bins, peak)
    const octave = partial(salience, t * bins, 2 * peak)
    const taper = Math.min(0.55, 0.18 * Math.max(0, octave / (fundamental + 1e-4) - 0.35))
    for (let b = 0; b < bins; b++) {
      const h = harmonic[t * bins + b]
      const low = h * bassMask[b]
      const multiple = Math.max(1, Math.round(b / peak))
      const delta = (b - multiple * peak) / (1.35 + multiple * 0.12)
      const lead = multiple > 8 ? 0 : (Math.exp(-delta * delta) * (h - low)) / (1 + (multiple - 1) * taper)
      parts[0] = low
      parts[1] = lead * (center?.[t * bins + b] ?? 1)
      parts[2] = 1 - h
      for (let j = 0; j < 3; j++) {
        masks[j][2 * b] = spectrum[2 * b] * parts[j]
        masks[j][2 * b + 1] = spectrum[2 * b + 1] * parts[j]
      }
    }
    for (let j = 0; j < 3; j++) {
      fft.completeSpectrum(masks[j])
      fft.inverseTransform(restored, masks[j])
      // Four overlapping sine windows have a constant sum of squares of two.
      for (let i = Math.max(0, size - t * hop); i < Math.min(size, samples.length + size - t * hop); i++) {
        stems[j][t * hop - size + i] += restored[2 * i] * windowing[i] * 0.5
      }
    }
  }
  for (let i = 0; i < samples.length; i++) backing[i] = samples[i] - bass[i] - melody[i] - percussion[i]
  return { bass, melody, backing, percussion }
}

// An overtone can be louder than the fundamental. Rank local peaks with matching
// partials, then penalize a high candidate supported by an octave below and its third.
function traceMelody(spec: Float32Array, count: number) {
  const low = 14,
    high = 118
  const previous = new Uint8Array(count * high)
  const score = new Float32Array(high)
  const local = new Float32Array(high)
  const pitches = Float32Array.from({ length: high }, (_, b) => 12 * Math.log2(b || 1))
  let best = low
  for (let t = 0; t < count; t++) {
    const start = t * bins
    let max = 0
    for (let b = low; b < high; b++) {
      const i = start + b
      const base = spec[i]
      if (!base || base < spec[i - 1] || base < spec[i + 1]) {
        local[b] = 0
        continue
      }
      const f = b + refinePeak(spec, i)
      const second = Math.min(2 * base, partial(spec, start, 2 * f))
      const third = Math.min(1.5 * base, partial(spec, start, 3 * f))
      const fourth = Math.min(base, partial(spec, start, 4 * f))
      const lower = f >= 2 * low ? Math.min(partial(spec, start, f / 2), partial(spec, start, 1.5 * f)) : 0
      const octave = Math.min(0.7, (lower * 2) / base)
      local[b] = (base + second * 0.72 + third * 0.6 + fourth * 0.26) * (1 - octave)
      max = Math.max(max, local[b])
    }
    let next = low,
      peak = -Infinity
    for (let b = low; b < high; b++) {
      let src = best,
        prior = score[best] - 1.65
      // Compare transitions in semitones. A fixed bin jump has very different
      // musical distances at opposite ends of the vocal register.
      for (
        let near = Math.max(low, Math.floor(b * 0.75));
        near <= Math.min(high - 1, Math.ceil(b * 1.34));
        near++
      ) {
        const candidate = score[near] - 0.22 * Math.abs(pitches[b] - pitches[near])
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
    line[t] = best + refinePeak(spec, t * bins + best)
    best = previous[t * high + best]
  }
  return line
}

function partial(spec: Float32Array, start: number, frequency: number) {
  const i = start + Math.round(frequency)
  return Math.max(spec[i - 1], spec[i], spec[i + 1])
}

function refinePeak(spec: Float32Array, i: number) {
  const offset = (0.5 * (spec[i + 1] - spec[i - 1])) / Math.max(1e-8, 2 * spec[i] - spec[i - 1] - spec[i + 1])
  return Math.max(-0.5, Math.min(0.5, offset))
}
