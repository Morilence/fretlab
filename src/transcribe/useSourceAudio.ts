import { useEffect, useRef, useState } from 'react'
import { comparisonAudio, type Audition } from '../useAudioAnalysis'
import { waveData, wavePath } from '../audioWave'
import type { Track } from '../analysis'
import { memory, type Reading } from './draft'
import { makeExercise } from './exercise'
import type { Editor } from './useEditor'
import { cursorAt } from './playTiming'

async function waveform(file: File) {
  // Keep playback independent of waveform decoding for long files and unsupported codecs.
  const decoder = new OfflineAudioContext(2, 1, 44100)
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  const downmix = new OfflineAudioContext(1, Math.ceil(buffer.length / 2), 22050)
  const node = downmix.createBufferSource()
  node.buffer = buffer
  node.connect(downmix.destination)
  node.start()
  const samples = (await downmix.startRendering()).getChannelData(0)
  return { samples, buffer, path: wavePath(samples, 260) }
}

function useRecording({ score: { exercise, practicing }, playback: { player, solo, rate } }: Editor) {
  const [file, setFile] = useState<File | null>(() =>
    exercise ? makeExercise(exercise) : (memory.recording?.file ?? null)
  )
  const [wave, setWave] = useState('')
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [samples, setSamples] = useState<Float32Array | null | undefined>(null)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState<Track | null>(null)
  const [start, setStart] = useState(() => (exercise ? 0 : (memory.recording?.start ?? 0)))
  const [end, setEnd] = useState(() => (exercise ? 0 : (memory.recording?.end ?? 0)))
  const [error, setError] = useState('')
  useEffect(() => {
    if (!practicing) memory.recording = file ? { file, start, end } : null
  }, [practicing, file, start, end])

  useEffect(() => {
    if (!file || !player.current) return
    const track = player.current
    const stem = solo.current
    let active = true
    const url = URL.createObjectURL(file)
    track.src = url
    track.preservesPitch = true
    track.onloadedmetadata = () => {
      if (!Number.isFinite(track.duration) || track.duration <= 0) {
        setError('durationError')
        return
      }
      setDuration(track.duration)
      setEnd((value) => value || track.duration)
      if (memory.recording?.file === file && memory.recording.start) {
        track.currentTime = memory.recording.start
        setTime(memory.recording.start)
      }
      if (file.size <= 60 * 1024 * 1024 && track.duration <= 1200) {
        waveform(file)
          .then(({ path, samples, buffer }) => {
            if (active) {
              setWave(path)
              setBuffer(buffer)
              setSamples(samples)
            }
          })
          .catch(() => {
            if (active) setSamples(undefined)
          })
      } else setSamples(undefined)
    }
    track.onerror = () => {
      setError('fileError')
      setPlaying(null)
    }
    return () => {
      active = false
      if (stem) {
        stem.pause()
        URL.revokeObjectURL(stem.src)
        stem.removeAttribute('src')
      }
      track.onloadedmetadata = null
      track.onerror = null
      track.pause()
      track.removeAttribute('src')
      track.load()
      URL.revokeObjectURL(url)
    }
  }, [file, player, solo])

  useEffect(() => {
    if (player.current) player.current.playbackRate = rate
    if (solo.current) solo.current.playbackRate = rate
  }, [file, rate, player, solo])

  function reset(next: File | null) {
    setPlaying(null)
    setSamples(null)
    setBuffer(undefined)
    setWave('')
    setError('')
    setTime(0)
    setDuration(0)
    setStart(0)
    setEnd(0)
    setFile(next)
  }
  return {
    file,
    reset,
    buffer,
    samples,
    duration,
    wave,
    start,
    end,
    time,
    playing,
    error,
    setStart,
    setEnd,
    setTime,
    setPlaying,
    setError,
  }
}

export function useSourceAudio(editor: Editor) {
  const { changeSource, sourceOpen: expanded, switchMode } = editor
  const {
    practicing,
    origin,
    bpm,
    timing,
    steps,
    setDetected,
    setDraft,
    setHistory,
    reviewing,
    setReviewPos,
    setCursor,
  } = editor.score
  const { player, solo, rate, stopTab, current } = editor.playback
  const recording = useRecording(editor)
  const { start, end, duration, time, playing, setTime, setPlaying, setError, setStart, setEnd, reset } =
    recording
  const grid = expanded ? undefined : origin
  const comparison = comparisonAudio(recording.file, grid?.track)
  const onPosition = reviewing ? setReviewPos : setCursor
  function onRead(result: Reading | null) {
    setDetected(result)
    if (!result) {
      setDraft((d) => ({ ...d, origin: undefined }))
      setHistory((stack) => stack.map((item) => ({ ...item, origin: undefined })))
    }
  }
  const onePass = useRef(false)
  const [busy, setBusy] = useState<'split' | 'notes' | null>(null)
  const [loop, setLoop] = useState(false)
  const [target, setTarget] = useState<Audition>({ name: 'mix' })
  const loaded = useRef<Track>('mix')
  useEffect(() => {
    const track = playing !== 'mix' ? solo.current : player.current
    if (!playing || !track) return
    let id: number
    function refresh() {
      if (!track) return
      if (grid && track.currentTime >= grid.end) {
        track.pause()
        onePass.current = false
      } else if (loop && !grid && track.currentTime >= end) track.currentTime = start
      else if (onePass.current && !grid && track.currentTime >= end) {
        track.pause()
        track.currentTime = end
        onePass.current = false
      }
      setTime(track.currentTime)
      id = requestAnimationFrame(refresh)
    }
    id = requestAnimationFrame(refresh)
    return () => cancelAnimationFrame(id)
  }, [playing, start, end, loop, player, grid, solo, setTime])

  useEffect(() => {
    const track = playing === 'mix' ? player.current : solo.current
    if (grid && playing && track && !track.paused) {
      const slot = cursorAt(((time - (grid.start + grid.offset)) * bpm) / 30, timing)
      onPosition(Math.min(steps.length - 1, Math.max(0, slot)))
    }
  }, [time, grid, bpm, steps.length, timing, playing, onPosition, player, solo])

  function open(next: File | null | undefined) {
    if (next === undefined || busy) return
    if (practicing) {
      setError('practiceError')
      return
    }
    changeSource(() => {
      stopTab()
      player.current?.pause()
      solo.current?.pause()
      onRead(null)
      setLoop(false)
      loaded.current = 'mix'
      setTarget({ name: 'mix' })
      reset(next)
    })
  }

  function seek(value: number) {
    if (!player.current) return
    const track = solo.current && !solo.current.paused ? solo.current : player.current
    track.currentTime = value
    if (value < start || value >= end) {
      onePass.current = false
      setLoop(false)
    }
    setError('')
    setTime(value)
  }

  function listen(fromStart = false, { name, pcm }: Audition = expanded ? target : comparison) {
    const track = name === 'mix' ? player.current : solo.current
    if (!track) return
    stopTab()
    const active = solo.current && !solo.current.paused ? solo.current : player.current
    let point = active && !active.paused ? active.currentTime : time
    if (active !== track) active?.pause()
    if (pcm && name !== loaded.current) {
      loaded.current = name
      URL.revokeObjectURL(track.src)
      const data = waveData(pcm.byteLength, 22050)
      new Int16Array(data.buffer, 44).set(pcm)
      track.src = URL.createObjectURL(new Blob([data.buffer], { type: 'audio/wav' }))
      track.preservesPitch = true
    }
    if (grid) {
      const first = grid.start + grid.offset
      const shift = name === 'vocals' ? (timing?.[current]?.shift ?? 0) : 0
      point = Math.max(grid.start, first + (fromStart ? 0 : ((current + shift) * 30) / bpm))
      if (point >= grid.end) point = Math.max(first, grid.end - 30 / bpm)
    } else if (fromStart || point >= end || (loop && point < start)) point = start
    onePass.current = !grid && point >= start && point < end
    track.currentTime = point
    track.playbackRate = rate
    setTime(point)
    setError('')
    track.play().catch((err) => {
      if (err.name !== 'AbortError') setError('playError')
    })
  }

  function toggle(next?: Audition) {
    if (playing && (!next || next.name === playing)) {
      const active = playing === 'mix' ? player.current : solo.current
      active?.pause()
    } else listen(false, next)
  }

  function selectRange(from: number, to: number) {
    if (from === start && to === end) return
    changeSource(() => {
      player.current?.pause()
      solo.current?.pause()
      setStart(from)
      setEnd(to)
      setError('')
      if (from || to !== duration) {
        setTime(from)
        if (player.current) player.current.currentTime = from
        if (solo.current?.src) solo.current.currentTime = from
      }
    })
  }

  function onPause(event: React.SyntheticEvent<HTMLAudioElement>) {
    if (player.current?.paused && solo.current?.paused) {
      setPlaying(null)
      setTime(event.currentTarget.currentTime)
    }
  }

  function onEnded() {
    if (loop && !grid) listen(true)
  }

  function startPractice() {
    stopTab()
    player.current?.pause()
    solo.current?.pause()
    switchMode()
  }

  return {
    recording,
    busy,
    setBusy,
    loaded,
    loop,
    setLoop,
    target,
    comparison,
    setTarget,
    onRead,
    open,
    seek,
    listen,
    toggle,
    selectRange,
    onPause,
    onEnded,
    startPractice,
  }
}
