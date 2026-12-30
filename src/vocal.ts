import FFT from 'fft.js'
import type { Detection } from './recognize'

const rate = 22050
const size = 1024
const minPitch = 36
const maxPitch = 84

// Input is an isolated vocal stem. Keep the contour at 10 ms resolution
// until after note segmentation so vibrato doesn't become separate plucks.
export function vocalNotes(samples: Float32Array): Detection[] {
  const frames = Math.ceil((samples.length * 100) / rate)
  const pitch = new Float32Array(frames)
  const level = new Float32Array(frames)
  const fft = new FFT(size * 2)
  const signal = new Float32Array(2 * size)
  const spectrum = new Float32Array(4 * size)
  const correlation = new Float32Array(4 * size)
  const similarity = new Float32Array(352)
  let peak = 0

  for (let i = 0; i < frames; i++) {
    const start = Math.round(((i + 0.5) * rate) / 100) - size / 2
    let power = 0
    for (let j = 0; j < size; j++) {
      const x = samples[start + j] ?? 0
      signal[j] = x
      power += x * x
    }
    // A short level window catches gaps between syllables that can share
    // the same pitch and overlap within the longer analysis window.
    let centerPower = 0
    for (let j = size / 2 - 110; j < size / 2 + 110; j++) centerPower += signal[j] ** 2
    level[i] = Math.sqrt(centerPower / 220)
    peak = Math.max(peak, level[i])
    if (level[i] < 0.0001) continue

    // McLeod pitch method: normalize the autocorrelation by the energy
    // of the two overlapping slices for each candidate lag.
    fft.realTransform(spectrum, signal)
    let strongest = 0
    for (let j = 0; j <= 2 * size; j += 2) {
      spectrum[j] = spectrum[j] ** 2 + spectrum[j + 1] ** 2
      if (j >= 12) strongest = Math.max(strongest, spectrum[j])
      spectrum[j + 1] = 0
    }
    fft.completeSpectrum(spectrum)
    fft.inverseTransform(correlation, spectrum)
    let energy = 2 * power
    for (let lag = 1; lag < similarity.length; lag++) {
      energy -= signal[lag - 1] ** 2 + signal[size - lag] ** 2
      similarity[lag] = (2 * correlation[2 * lag]) / energy
    }
    const previous = pitch[i - 1] || 0
    let best = 0.65
    for (let lag = 20; lag < similarity.length - 1; lag++) {
      const a = similarity[lag - 1]
      const b = similarity[lag]
      const c = similarity[lag + 1]
      if (b < a || b <= c || b < 0.6) continue
      const period = lag + (0.5 * (a - c)) / (a - 2 * b + c)
      const midi = 69 + 12 * Math.log2(rate / (440 * period))
      if (midi < minPitch - 0.5 || midi >= maxPitch + 0.5) continue
      // The smallest good period wins over equally periodic multiples.
      const score = b + (Math.abs(midi - previous) < 1 ? 0.025 : 0)
      if (score > best) {
        pitch[i] = midi
        best = score + 0.035
      }
    }
    // Simultaneous voices can share a period even when neither sings its
    // fundamental. Prefer a supported partial over that phantom bass note.
    if (!pitch[i]) continue
    const fundamental = pitch[i]
    const bin = (440 * 2 ** ((fundamental - 69) / 12) * 2 * size) / rate
    if (powerAt(bin) < 0.025 * strongest) {
      let evidence = 0
      pitch[i] = 0
      for (let k = 2; k <= 4; k++) {
        const candidate = bin * k
        const midi = fundamental + 12 * Math.log2(k)
        if (midi >= maxPitch + 0.5) break
        const base = powerAt(candidate)
        if (base < 0.1 * strongest) continue
        const score =
          base +
          0.55 * Math.min(2 * base, powerAt(2 * candidate)) +
          0.2 * Math.min(2 * base, powerAt(3 * candidate))
        const fit = score * (Math.abs(midi - previous) < 2 ? 1.4 : 1)
        if (fit > evidence) {
          evidence = fit
          pitch[i] = midi
        }
      }
    }
  }

  const notes: Detection[] = []
  let start = 0
  let last = -1
  for (let i = 0; i < frames; i++) {
    if (!pitch[i] || level[i] < peak * 0.016) {
      pitch[i] = 0
      continue
    }
    // Bridge occasional failed pitch estimates, but retain breath gaps.
    if (last < 0 || i - last > 4) {
      if (last >= start) segment(start, last + 1)
      start = i
    }
    last = i
  }
  if (last >= start) segment(start, last + 1)
  return notes

  function powerAt(bin: number) {
    const i = 2 * Math.round(bin)
    return Math.max(spectrum[i - 2], spectrum[i], spectrum[i + 2])
  }

  function segment(from: number, end: number) {
    const costs = new Float32Array(maxPitch + 1)
    const change = new Uint8Array((end - from) * costs.length)
    const path = new Uint8Array(end - from)
    // Each frame may continue its note or start a new note. A bounded
    // pitch-error cost keeps brief octave errors from breaking a phrase.
    let best = 0
    for (let i = from; i < end; i++) {
      const transition = best + 4
      // Stable vowels carry more pitch evidence than rapid scoops or vibrato.
      const motion = Math.abs(pitch[Math.min(end - 1, i + 1)] - pitch[Math.max(from, i - 1)])
      const weight = 1 / (1 + motion * 4)
      best = Infinity
      for (let m = minPitch; m <= maxPitch; m++) {
        if (costs[m] > transition) {
          costs[m] = transition
          change[(i - from) * costs.length + m] = 1
        }
        if (pitch[i]) costs[m] += weight * Math.min(2, (pitch[i] - m) ** 2)
        if (costs[m] < best) {
          best = costs[m]
          path[i - from] = m
        }
      }
    }
    for (let i = path.length - 1; i > 0; i--) {
      if (!change[i * costs.length + path[i]]) path[i - 1] = path[i]
    }

    for (let i = 0; i < path.length; ) {
      const m = path[i]
      const first = i
      let power = 0
      while (i < path.length && path[i] === m) power += level[from + i++] ** 2
      if (i - first < 7) continue
      const startTimeSeconds = (from + first) / 100
      notes.push({
        // Notes below a standard guitar's open sixth string move up one octave.
        pitchMidi: m < 40 ? m + 12 : m,
        startTimeSeconds,
        durationSeconds: Math.min(samples.length / rate, (from + i) / 100) - startTimeSeconds,
        amplitude: Math.sqrt(power / (i - first)) / peak,
      })
    }
  }
}
