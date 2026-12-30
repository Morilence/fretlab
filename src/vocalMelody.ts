import type { Detection } from './recognize'

const hop = 256
const period = hop / 16000
const low = 36
const high = 84

type Infer = (audio: Float32Array) => Promise<{ pitch: Float32Array; confidence: Float32Array }>

// SwiftF0 uses 16 kHz and a 16 ms hop. Crop the network's context, not the
// notes: a vowel sustained across two inference windows is still one note.
export async function vocalMelody(samples: Float32Array, infer: Infer, progress: (percent: number) => void) {
  const duration = samples.length / 22050
  const frames = Math.ceil(duration / period)
  const pitch = new Float32Array(frames)
  const strength = new Float32Array(frames)
  const level = new Float32Array(frames)
  let power = 0
  let peak = 0
  for (let first = 0; first < frames; first += 1500) {
    const end = Math.min(frames, first + 1500)
    const left = Math.max(0, first - 11)
    const right = Math.min(frames, end + 11)
    const audio = new Float32Array((right - left) * hop)
    for (let i = 0; i < audio.length; i++) {
      const pos = ((i + left * hop) * 22050) / 16000
      const j = Math.floor(pos)
      const t = pos - j
      // Low-pass and interpolate the 22.05 kHz mono stem in a single pass.
      audio[i] =
        ((1 - t) * (samples[j - 1] ?? 0) +
          (2 - t) * (samples[j] ?? 0) +
          (1 + t) * (samples[j + 1] ?? 0) +
          t * (samples[j + 2] ?? 0)) /
        4
    }
    const result = await infer(audio)
    for (let i = first; i < end; i++) {
      const frame = i - left
      let sum = 0
      for (let j = frame * hop; j < (frame + 1) * hop; j++) sum += audio[j] ** 2
      level[i] = Math.sqrt((sum + power) / (2 * hop))
      power = sum
      peak = Math.max(peak, level[i])
      pitch[i] = 69 + 12 * Math.log2(result.pitch[frame] / 440)
      strength[i] = result.confidence[frame]
    }
    progress(Math.round((end * 95) / frames))
  }
  if (!peak) return []
  return segment(pitch, strength, level, peak, duration)
}

// Jointly fit fretted pitches and rests. A brief loss of pitch confidence
// needn't break a vowel, but a dip between two syllables can split a unison.
function segment(
  pitch: Float32Array,
  strength: Float32Array,
  level: Float32Array,
  peak: number,
  duration: number
) {
  const costs = new Float64Array(high + 1).fill(Infinity)
  const starts = new Int32Array(high + 1)
  const back = new Int32Array(pitch.length + 1)
  const choice = new Uint8Array(pitch.length + 1)
  let best = 0
  for (let i = 0; i < pitch.length; i++) {
    const fresh = best + 5
    const voiced =
      level[i] > Math.max(0.00035, peak * 0.012) && pitch[i] >= low - 0.5 && pitch[i] < high + 0.5
    const c = voiced ? Math.min(0.99, Math.max(0.01, strength[i])) : 0.01
    let left = 0,
      right = 0
    for (let d = 1; d <= 4; d++) {
      left = Math.max(left, level[i - d] ?? 0)
      right = Math.max(right, level[i + d] ?? 0)
    }
    const dip = 20 * Math.log10(Math.min(left, right) / Math.max(1e-7, level[i]))
    const rest = Math.log((1 - c) / c) + Math.max(0, dip - 8)
    back[i + 1] = i
    for (let m = low; m <= high; m++) {
      if (fresh < costs[m]) {
        costs[m] = fresh
        starts[m] = i
      }
      costs[m] += rest + (voiced ? c * Math.min(2, Math.abs(pitch[i] - m)) : 0)
      if (costs[m] < best) {
        best = costs[m]
        back[i + 1] = starts[m]
        choice[i + 1] = m
      }
    }
  }
  const notes: Detection[] = []
  for (let end = pitch.length; end > 0; end = back[end]) {
    const first = back[end]
    const m = choice[end]
    if (!m || end - first < 4) continue
    let power = 0
    for (let i = first; i < end; i++) power += level[i] ** 2
    const amplitude = Math.sqrt(power / (end - first)) / peak
    if (amplitude < 0.02) continue
    const start = Math.max(0, (first - 0.5) * period)
    notes.push({
      pitchMidi: m < 40 ? m + 12 : m,
      startTimeSeconds: start,
      durationSeconds: Math.min(duration, (end - 0.5) * period) - start,
      amplitude,
      cents: contour(pitch, strength, first, end, m),
    })
  }
  return notes.reverse()
}

// A smoothed 32 ms curve preserves slides and vibrato without a fresh pick
// attack at every semitone crossing. Ignore octave errors and unvoiced edges.
function contour(pitch: Float32Array, strength: Float32Array, first: number, end: number, midi: number) {
  const segments = Math.ceil((end - first) / 2)
  return Array.from({ length: segments + 1 }, (_, k) => {
    const center = first + ((end - first - 1) * k) / segments
    let cents = 0,
      weight = 0
    for (let i = Math.max(first, Math.floor(center) - 1); i < Math.min(end, center + 2); i++) {
      const delta = pitch[i] - midi
      if (strength[i] < 0.5 || Math.abs(delta) > 2) continue
      const w = (2 - Math.abs(i - center)) * strength[i]
      cents += delta * 100 * w
      weight += w
    }
    return weight ? Math.round(cents / weight) : 0
  })
}
