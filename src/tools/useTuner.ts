import { useEffect, useRef, useState } from 'react'
import { audio } from '../audio'
import { hz, strings, touchPractice, useTransport } from '../music'

// YIN's normalized difference locates the first reliable period even when
// the second harmonic is louder than the fundamental on a low string.
function detectPitch(samples: Float32Array, rate: number) {
  const minLag = Math.floor(rate / 420)
  const maxLag = Math.ceil(rate / 65)
  const width = Math.min(maxLag * 2, samples.length - maxLag - 1)
  let power = 0
  for (let i = 0; i < width; i++) power += samples[i] ** 2
  if (power / width < 0.000009) return null
  let sum = 0,
    left = 1,
    center = 1
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let delta = 0
    for (let i = 0; i < width; i++) delta += (samples[i] - samples[i + lag]) ** 2
    sum += delta
    const right = sum ? (delta * lag) / sum : 1
    if (lag > minLag && center < 0.14 && center < left && center <= right) {
      const offset = (left - right) / (2 * (left + right - 2 * center))
      return rate / (lag - 1 + offset)
    }
    left = center
    center = right
  }
  return null
}

export function useTuner() {
  const [index, setIndex] = useState(5)
  const [mode, setMode] = useState<'off' | 'waiting' | 'on'>('off')
  const [error, setError] = useState('')
  const [frequency, setReading] = useState<number | null>(null)
  const [offset, setOffset] = useState(0)
  const end = useRef(() => {})
  const ignoreUntil = useRef(0)
  const { start, pos, playing, stop } = useTransport()
  const target = strings[index]
  const reading = playing ? hz(target + (pos === 0 ? offset / 100 : 0)) : frequency
  const cents = reading && Math.round(1200 * Math.log2(reading / hz(target)))
  const tuned = cents !== null && Math.abs(cents) <= 3
  useEffect(() => () => end.current(), [])

  function closeMic() {
    end.current()
    setMode('off')
    setReading(null)
  }

  async function openMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('insecure')
      return
    }
    setError('')
    stop()
    setMode('waiting')
    let cancelled = false
    let context: AudioContext | undefined
    let stream: MediaStream | undefined
    let timer = 0
    end.current = () => {
      cancelled = true
      window.clearInterval(timer)
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close()
      end.current = () => {}
    }
    try {
      context = new AudioContext()
      await context.resume()
      if (cancelled) return
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      stream.getAudioTracks()[0].onended = () => {
        closeMic()
        setError('disconnected')
      }
      const analyser = context.createAnalyser()
      const rate = context.sampleRate
      analyser.fftSize = rate > 96000 ? 8192 : 4096
      const lowpass = context.createBiquadFilter()
      lowpass.frequency.value = 470
      context.createMediaStreamSource(stream).connect(lowpass).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const history: number[] = []
      let misses = 0
      setMode('on')
      touchPractice()
      timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        const frequency = performance.now() < ignoreUntil.current ? null : detectPitch(samples, rate)
        if (frequency) {
          misses = 0
          history.push(frequency)
          if (history.length > 3) history.shift()
          setReading([...history].sort((a, b) => a - b)[Math.floor(history.length / 2)])
        } else if (++misses === 3) {
          history.length = 0
          setReading(null)
        }
      }, 80)
    } catch (reason) {
      if (cancelled) return
      closeMic()
      setError(
        reason instanceof DOMException && reason.name === 'NotAllowedError' ? 'permission' : 'unavailable'
      )
    }
  }

  function reference(detune: number) {
    if (playing && offset === detune) {
      stop()
      ignoreUntil.current = performance.now() + 180
      return
    }
    setOffset(detune)
    ignoreUntil.current = performance.now() + (detune ? 2950 : 2250)
    setReading(null)
    start(detune ? 2 : 1, detune ? 1.4 : 2.1, (i, at) =>
      audio.note(target + (i === 0 ? detune / 100 : 0), at, detune ? 1.2 : 2, 0.86, index + 1, 'reference')
    )
  }
  function selectString(i: number) {
    stop()
    setIndex(i)
    setReading(null)
    ignoreUntil.current = performance.now() + 180
  }
  return {
    tuned,
    index,
    mode,
    target,
    reading,
    cents,
    playing,
    offset,
    error,
    openMic,
    closeMic,
    reference,
    stop,
    selectString,
  }
}
