import FFT from 'fft.js'
import type { Detection } from './recognize'

const framesPerMinute = 6000

// Log energy plus a high-frequency component for quieter pick and snare attacks.
// Round each 10 ms boundary independently: at 22.05 kHz a frame is 220.5 samples.
export function beatEnvelope(samples: Float32Array): number[] {
  const levels = []
  for (let start = 0; start < samples.length; ) {
    const end = Math.min(samples.length, Math.round((levels.length + 1) * 220.5))
    let power = 0
    let treble = 0
    for (let i = start; i < end; i++) {
      power += samples[i] ** 2
      treble += Math.abs(samples[i] - (i ? samples[i - 1] : 0))
    }
    const size = end - start
    levels.push(Math.log1p(500 * (Math.sqrt(power / size) + (0.5 * treble) / size)))
    start = end
  }
  return levels
}

export function detectTempo(envelope: number[], notes: Detection[], fallback: number) {
  const uncertain = { bpm: fallback, offset: 0, confident: false }
  const length = notes.reduce(
    (n, note) => Math.max(n, Math.round(note.startTimeSeconds * 100) + 1),
    envelope.length
  )
  if (length < 160) return uncertain
  const size = 2 ** Math.ceil(Math.log2(Math.max(8192, length * 2)))
  const pulses = new Float32Array(size)
  const attacks = new Float32Array(length)
  let strength = 0
  let weight = 0
  for (let i = 0; i < envelope.length; i++) {
    pulses[i] = Math.max(0, envelope[i] - (envelope[i - 2] ?? 0)) ** 1.4
    strength += pulses[i]
  }
  // Six simultaneous strings are one onset, not six independent votes.
  for (const note of notes) {
    const frame = Math.round(note.startTimeSeconds * 100)
    if (note.amplitude <= attacks[frame]) continue
    weight += note.amplitude - attacks[frame]
    attacks[frame] = note.amplitude
  }
  if (!strength && !weight) return uncertain
  const mix = !strength ? 1 : !weight ? 0 : 0.25
  let energy = 0
  for (let i = 0; i < length; i++) {
    pulses[i] = (pulses[i] * (1 - mix)) / (strength || 1) + (attacks[i] * mix) / (weight || 1)
    energy += pulses[i] ** 2
    pulses[i] -= 1 / length
  }

  // Periodic energy at a quarter note and its subdivisions. Testing the
  // fundamental separately avoids calling every eighth-note pulse a beat.
  const spectrum = new Float32Array(size * 2)
  new FFT(size).realTransform(spectrum, pulses)
  const binPower = (bin: number) => spectrum[bin * 2] ** 2 + spectrum[bin * 2 + 1] ** 2
  const power = (bpm: number) => {
    const position = (bpm * size) / framesPerMinute
    const center = Math.round(position)
    const peak = binPower(center)
    // Interpolate power between FFT bins. Over a whole song, even a
    // quarter BPM of rounding can move the grid by an entire beat.
    const left = binPower(center - 1)
    const right = binPower(center + 1)
    const x = position - center
    return peak + 0.5 * x * (right - left + x * (left + right - 2 * peak))
  }
  let best = 0
  let bpm = 0
  for (let tick = 4000; tick <= 20000; tick++) {
    const candidate = tick / 100
    const fundamental = power(candidate)
    const subdivisions = 0.3 * power(2 * candidate) + 0.1 * power(3 * candidate) + 0.3 * power(4 * candidate)
    const score = (fundamental + subdivisions) / candidate ** 0.4
    if (score > best) {
      bpm = candidate
      best = score
    }
  }
  // Consecutive equal subdivisions may themselves form a stronger peak.
  // Regularly alternating accents support the slower of the two rates.
  const half = Math.round(bpm * 50) / 100
  if (bpm >= 80 && power(bpm) > 0.6 && power(half) > 0.04) bpm = half
  // Keep an integer when the difference over the clip is below 1/32 beat.
  if (Math.abs(bpm - Math.round(bpm)) * length < framesPerMinute / 32) bpm = Math.round(bpm)
  const period = framesPerMinute / bpm
  const fundamental = power(bpm)
  const coherence = fundamental + 0.5 * power(2 * bpm) + 0.25 * power(4 * bpm)
  // Randomly scattered onsets have expected spectral power close to energy.
  // Require a clear peak above that floor. A short click track can instead
  // qualify through very high phase agreement over at least four attacks.
  const regular = fundamental >= 0.75 && energy <= 0.28
  if (length < 3 * period || fundamental < 0.004 || (!regular && coherence < 12 * energy)) return uncertain

  // Fold the onsets at the actual BPM. Pick the strongest 60 ms window
  // rather than averaging across accents and syncopated subdivisions.
  const histogram = new Float32Array(Math.round(period))
  for (let i = 0; i < length; i++) {
    const bin = Math.round(((i % period) * histogram.length) / period) % histogram.length
    histogram[bin] += pulses[i]
  }
  let start = 0
  let highest = 0
  for (let i = 0; i < histogram.length; i++) {
    let peak = 0
    for (let j = -3; j <= 3; j++) {
      peak += (4 - Math.abs(j)) * histogram[(i + j + histogram.length) % histogram.length]
    }
    if (peak > highest) {
      highest = peak
      start = i
    }
  }
  return { bpm, offset: start > period - 2 ? 0 : start / 100, confident: true }
}
