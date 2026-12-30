type Drum = 'kick' | 'snare' | 'hat' | 'click' | 'accent'
export type GuitarKind = 'acoustic' | 'electric'
type StringSound = GuitarKind | 'bass' | 'reference'

const rate = 44100
const tau = 2 * Math.PI

/** A plucked string. Only the first turn of the waveguide needs additive synthesis. */
export function stringPCM(midi: number, kind: StringSound, stringNumber?: number) {
  const bass = kind === 'bass'
  const clean = kind === 'reference'
  const electric = kind === 'electric'
  const hz = 440 * 2 ** ((midi - 69) / 12)
  const period = rate / hz
  const delay = Math.floor(period - Math.max(0.5, period * (electric ? 0.004 : 0.026)))
  const samples = new Float32Array(rate * (electric ? 7.5 : bass ? 5 : 4))
  // A thicker string at the same pitch gives a rounder attack and fewer high partials.
  const gauge = stringNumber ? (stringNumber - 1) / 5 : 0.4
  const pick = bass ? 0.225 : electric ? 0.145 + 0.05 * gauge : 0.117 + 0.12 * gauge + 0.02 * Math.sin(midi)
  const cutoff = bass ? 3200 : electric ? 5400 : 11600 - 6000 * gauge
  let energy = 0
  for (let n = 1; n <= 64 && (n === 1 || n * hz < cutoff); n++) {
    const f = n * hz
    // A magnetic pickup samples the string near the bridge. The soundboard
    // instead reinforces the air and top resonances of the acoustic guitar.
    const body = electric
      ? 0.25 + 0.75 * Math.abs(Math.sin(Math.PI * n * (0.075 + 0.018 * gauge)))
      : bass ? 1 : 1 + 0.26 / (1 + ((f - 205) / 34) ** 2)
    const amp =
      (body * Math.sin(Math.PI * n * pick) * Math.exp(-((f / cutoff) ** 2))) /
      n ** (bass ? 1.7 : clean ? 1.5 : electric ? 1.42 : 1.19)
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
  let bend = period * (bass ? 0.001 : electric ? 0.002 : 0.004)
  const damping = Math.min(0.41, (bass ? 72 : electric ? 10 + 6 * gauge : 61 + 58 * gauge) / hz)
  const decay = electric ? 1.85 * (110 / hz) ** 0.1 : (bass ? 1.15 : 0.85) * (110 / hz) ** 0.22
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
      value += noise * (bass ? 0.17 : electric ? 0.32 : 0.86) * Math.exp(-100 * t)
      if (kind === 'acoustic') {
        const body = Math.sin(tau * 102 * t) + Math.sin(tau * 205 * t) + 0.5 * Math.sin(tau * 410 * t)
        value += 0.051 * body * Math.exp(-33 * t)
      }
    }
    samples[i] = value * Math.min(1, i / 59, (samples.length - i) / 3000)
  }
  if (!bass && !electric) {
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

// The strings share the overdrive stage, so a chord can push it harder than
// one note. Keep drums, backing bass and the tuning reference on the dry bus.
function createAmp(ctx: AudioContext, output: AudioNode, amount: number) {
  function filter(type: BiquadFilterType, frequency: number, q: number, gain = 0) {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = frequency
    node.Q.value = q
    node.gain.value = gain
    return node
  }
  const input = filter('highpass', 80, -3)
  const drive = ctx.createGain()
  const saturation = ctx.createWaveShaper()
  saturation.oversample = '4x'
  saturation.curve = Float32Array.from({ length: 4097 }, (_, i) =>
    Math.tanh(3 * (i / 2048 - 1) + 0.11) - Math.tanh(0.11)
  )
  const trim = ctx.createGain()
  input
    .connect(filter('lowshelf', 285, 0, -4))
    .connect(filter('peaking', 980, 0.7, 3))
    .connect(drive)
    .connect(saturation)
    .connect(filter('highpass', 72, -3))
    .connect(filter('peaking', 135, 0.9, 2.8))
    .connect(filter('peaking', 2300, 1.3, 2))
    .connect(filter('lowpass', 4100, -3))
    .connect(filter('lowpass', 4700, -3))
    .connect(trim)
    .connect(output)
  function setDrive(value: number, initial = false) {
    const gain = 1 + 50 * value ** 2
    // Start with matched gain and trim, then smooth slider changes.
    const smoothing = initial ? 0 : 0.008
    drive.gain.setTargetAtTime(gain / 3, ctx.currentTime, smoothing)
    trim.gain.setTargetAtTime(0.17 + 0.88 / gain, ctx.currentTime, smoothing)
  }
  setDrive(amount, true)
  return { input, setDrive }
}

class Instruments {
  private context?: AudioContext
  private input!: GainNode
  private master!: GainNode
  private volume = 0.8
  private guitar: GuitarKind = 'acoustic'
  private amp?: ReturnType<typeof createAmp>
  private drive = 0.65
  private sustain = 5.5
  private ringing = new Map<number, AudioBufferSourceNode>()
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

  setGuitar(guitar: GuitarKind, drive: number, sustain: number) {
    if (this.guitar !== guitar) {
      for (const source of this.ringing.values()) this.release(source)
      this.ringing.clear()
    }
    this.guitar = guitar
    this.drive = drive
    this.sustain = sustain
    this.amp?.setDrive(drive, !this.voices.size)
  }

  // Free playing lets other strings ring. Sequenced notes use their written
  // lengths and can belong to independent melody and accompaniment tracks.
  pluck(midi: number, stringNumber: number) {
    const prior = this.ringing.get(stringNumber)
    if (prior) this.release(prior)
    const length = this.guitar === 'electric' ? this.sustain : 3.6
    const source = this.play(this.guitar, midi, undefined, length, 0.86, stringNumber, true)
    this.ringing.set(stringNumber, source)
    return source
  }

  note(
    midi: number,
    at?: number,
    duration = 2,
    velocity = 0.86,
    stringNumber?: number,
    kind: StringSound = this.guitar,
    cents?: number[]
  ) {
    this.play(kind, midi, at, duration, velocity, stringNumber, false, cents)
  }

  bass(midi: number, at?: number, duration = 2, velocity = 0.86) {
    this.play('bass', midi, at, duration, velocity)
  }

  drum(kind: Drum, at?: number, velocity = 0.8) {
    this.play(kind, 0, at, 1, velocity)
  }

  release(source: AudioBufferSourceNode) {
    const envelope = this.voices.get(source)
    if (!envelope) return
    const now = this.context!.currentTime
    envelope.gain.cancelScheduledValues(now)
    envelope.gain.setTargetAtTime(0, now, 0.003)
    source.stop(now + 0.018)
    this.voices.delete(source)
  }

  stop() {
    this.ringing.clear()
    for (const source of this.voices.keys()) this.release(source)
  }

  private play(
    kind: StringSound | Drum,
    midi: number,
    at: number | undefined,
    duration: number,
    velocity: number,
    stringNumber?: number,
    letRing = false,
    cents?: number[]
  ) {
    this.unlock()
    const ctx = this.context!
    const key = kind + midi + '/' + (stringNumber ?? '')
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const samples =
        kind === 'acoustic' || kind === 'electric' || kind === 'reference' || kind === 'bass'
          ? stringPCM(midi, kind, stringNumber)
          : drumPCM(kind)
      buffer = ctx.createBuffer(1, samples.length, rate)
      buffer.getChannelData(0).set(samples)
      if (this.buffers.size >= 40) this.buffers.delete(this.buffers.keys().next().value!)
      this.buffers.set(key, buffer)
    }
    const source = ctx.createBufferSource()
    const envelope = ctx.createGain()
    source.buffer = buffer
    if (kind === 'electric' && !this.amp) {
      this.amp = createAmp(ctx, this.input, this.drive)
    }
    source.connect(envelope).connect(kind === 'electric' ? this.amp!.input : this.input)
    const start = Math.max(ctx.currentTime, at ?? 0)
    // Bend the individual voice, never the cached waveform or accompanying chord.
    if (cents?.length === 1) source.detune.value = cents[0]
    else if (cents?.length) source.detune.setValueCurveAtTime(cents, start, duration)
    envelope.gain.value = 0
    envelope.gain.setValueAtTime(velocity, start)
    const fade = letRing ? duration * 0.2 : 0
    envelope.gain.setTargetAtTime(0, start + duration - fade, fade ? fade / 5 : 0.022)
    this.voices.set(source, envelope)
    source.onended = () => {
      if (stringNumber && this.ringing.get(stringNumber) === source) this.ringing.delete(stringNumber)
      this.voices.delete(source)
      source.disconnect()
      envelope.disconnect()
    }
    source.start(start)
    source.stop(start + duration + 0.15)
    return source
  }
}

export const audio = new Instruments()
