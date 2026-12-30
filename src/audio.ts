type Drum = 'kick' | 'snare' | 'hat' | 'click' | 'accent'
type StringSound = 'guitar' | 'bass'

const rate = 44100
const tau = 2 * Math.PI

/** A plucked string. Only the first turn of the waveguide needs additive synthesis. */
export function stringPCM(midi: number, bass: boolean, stringNumber?: number, clean = false) {
  const hz = 440 * 2 ** ((midi - 69) / 12)
  const period = rate / hz
  const delay = Math.floor(period - Math.max(0.5, period * 0.026))
  const samples = new Float32Array(rate * (bass ? 5 : 4))
  // A thicker string at the same pitch gives a rounder attack and fewer high partials.
  const gauge = stringNumber ? (stringNumber - 1) / 5 : 0.4
  const pick = bass ? 0.225 : 0.117 + 0.12 * gauge + 0.02 * Math.sin(midi)
  const cutoff = bass ? 3200 : 11600 - 6000 * gauge
  let energy = 0
  for (let n = 1; n <= 64 && (n === 1 || n * hz < cutoff); n++) {
    const f = n * hz
    const body = bass ? 1 : 1 + 0.26 / (1 + ((f - 205) / 34) ** 2)
    const amp =
      (body * Math.sin(Math.PI * n * pick) * Math.exp(-((f / cutoff) ** 2))) /
      n ** (bass ? 1.7 : clean ? 1.5 : 1.19)
    const phase = 1.7 * Math.sin(n * 1.8 + midi)
    const step = (tau * n) / period
    const coefficient = 2 * Math.cos(step)
    let wave = amp * Math.sin(phase)
    let prior = amp * Math.sin(phase - step)
    for (let i = 0; i <= delay; i++) {
      samples[i] += wave
      const next = coefficient * wave - prior
      prior = wave
      wave = next
    }
    energy += (amp * amp) / 2
  }

  // The all-pass handles fractional delay and slight string dispersion.
  // The short pitch overshoot models extra tension at the instant of plucking.
  const fraction = period - delay
  let bend = period * (bass ? 0.001 : 0.004)
  const damping = Math.min(0.41, (bass ? 72 : 61 + 58 * gauge) / hz)
  const decay = (bass ? 1.15 : 0.85) * (110 / hz) ** 0.22
  const loss = Math.exp(-1 / (decay * hz))
  let previous = samples[0]
  for (let i = delay + 1, j = 1; i < samples.length; i++, j++) {
    const x = loss * (samples[j] + damping * (samples[j - 1] + samples[j + 1] - 2 * samples[j]))
    bend *= 0.99955
    const allpass = (1 - fraction + bend) / (1 + fraction - bend)
    samples[i] = previous + allpass * (x - samples[i - 1])
    previous = x
  }

  const level = (bass ? 0.2 : 0.145) / Math.sqrt(energy)
  let noise = 0
  for (let i = 0; i < samples.length; i++) {
    let value = samples[i] * level
    // Keep the random pick noise and 205 Hz body tap out of dictation references.
    if (!clean && i < rate / 5) {
      const t = i / rate
      noise = noise * 0.55 + (Math.random() - 0.5) * 0.45
      value += noise * (bass ? 0.17 : 0.86) * Math.exp(-100 * t)
      if (!bass) {
        const body = Math.sin(tau * 102 * t) + Math.sin(tau * 205 * t) + 0.5 * Math.sin(tau * 410 * t)
        value += 0.051 * body * Math.exp(-33 * t)
      }
    }
    samples[i] = value * Math.min(1, i / 59, (samples.length - i) / 3000)
  }
  if (!bass) {
    // Sparse early reflections, baked into the sample to keep polyphony cheap.
    for (let i = 1931; i < samples.length; i++) {
      samples[i] += 0.085 * samples[i - 481] - 0.085 * samples[i - 1337] + 0.094 * samples[i - 1931]
    }
  }
  return samples
}

function drumPCM(kind: Drum) {
  const samples = new Float32Array(Math.ceil(rate * (kind === 'kick' ? 0.6 : kind === 'snare' ? 0.38 : 0.13)))
  let last = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    const noise = Math.random() * 2 - 1
    let value: number
    if (kind === 'kick') {
      value = 0.76 * Math.sin(tau * (51 * t + 2.1 * (1 - Math.exp(-65 * t)))) * Math.exp(-12 * t)
    } else if (kind === 'snare') {
      value =
        0.34 * Math.sin(tau * 179 * t) * Math.exp(-31 * t) + 0.36 * (noise - 0.45 * last) * Math.exp(-18 * t)
    } else if (kind === 'hat') {
      value = 0.15 * (noise - last) * Math.exp(-45 * t)
    } else {
      const phase = tau * (kind === 'accent' ? 1540 : 980) * t
      value = (0.44 * Math.sin(phase) + 0.13 * Math.sin(phase * 1.52)) * Math.exp(-58 * t)
    }
    samples[i] = value * Math.min(1, i / 22)
    last = noise
  }
  return samples
}

class Instruments {
  private context?: AudioContext
  private input!: GainNode
  private master!: GainNode
  private volume = 0.8
  private buffers = new Map<string, AudioBuffer>()
  private voices = new Map<AudioBufferSourceNode, GainNode>()

  unlock() {
    if (!this.context) {
      const ctx = (this.context = new AudioContext({ latencyHint: 'interactive' }))
      this.input = ctx.createGain()
      this.input.gain.value = 0.25
      // Smooth peaks when strumming several strings over the rhythm section.
      const limiter = ctx.createWaveShaper()
      limiter.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i - 1024) / 256))
      this.master = ctx.createGain()
      this.master.gain.value = this.volume
      this.input.connect(limiter).connect(this.master).connect(ctx.destination)
    }
    if (this.context.state !== 'running') void this.context.resume()
  }

  now() {
    if (!this.context) this.unlock()
    return this.context!.currentTime
  }

  get sounding() {
    return this.voices.size > 0 && this.context?.state === 'running'
  }

  setVolume(value: number) {
    this.volume = Math.min(1, Math.max(0, value))
    if (this.context) this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.01)
  }

  note(midi: number, at?: number, duration = 2, velocity = 0.86, stringNumber?: number) {
    this.play('guitar', midi, at, duration, velocity, stringNumber)
  }

  bass(midi: number, at?: number, duration = 2, velocity = 0.86) {
    this.play('bass', midi, at, duration, velocity)
  }

  drum(kind: Drum, at?: number, velocity = 0.8) {
    this.play(kind, 0, at, 1, velocity)
  }

  stop() {
    if (!this.context) return
    const now = this.context.currentTime
    for (const [source, envelope] of this.voices) {
      envelope.gain.cancelScheduledValues(now)
      envelope.gain.setTargetAtTime(0, now, 0.003)
      source.stop(now + 0.018)
    }
    this.voices.clear()
  }

  private play(
    kind: StringSound | Drum,
    midi: number,
    at: number | undefined,
    duration: number,
    velocity: number,
    stringNumber?: number
  ) {
    this.unlock()
    const ctx = this.context!
    const key = kind + midi + '/' + (stringNumber ?? '')
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const samples =
        kind === 'guitar' || kind === 'bass' ? stringPCM(midi, kind === 'bass', stringNumber) : drumPCM(kind)
      buffer = ctx.createBuffer(1, samples.length, rate)
      buffer.getChannelData(0).set(samples)
      if (this.buffers.size >= 40) this.buffers.delete(this.buffers.keys().next().value!)
      this.buffers.set(key, buffer)
    }
    const source = ctx.createBufferSource()
    const envelope = ctx.createGain()
    source.buffer = buffer
    source.connect(envelope).connect(this.input)
    const start = Math.max(ctx.currentTime, at ?? 0)
    envelope.gain.value = 0
    envelope.gain.setValueAtTime(velocity, start)
    envelope.gain.setTargetAtTime(0, start + duration, 0.022)
    this.voices.set(source, envelope)
    source.onended = () => {
      this.voices.delete(source)
      source.disconnect()
      envelope.disconnect()
    }
    source.start(start)
    source.stop(start + duration + 0.15)
  }
}

export const audio = new Instruments()
