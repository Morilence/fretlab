import { useEffect, useMemo, useRef, useState } from 'react'
import { waveData, wavePath } from './audioWave'
import {
  AnalysisError,
  type ProgressValues,
  analyzeAudio,
  separate,
  presentTracks,
  tracks,
  type Analysis,
  type ModelStage,
  type Stems,
  type Track,
} from './analysis'

const separated = new WeakMap<File, Stems>()
export type Audition = { name: Track; pcm?: Int16Array }

// Compare the transcribed voice even if another stem was auditioned afterwards.
export function comparisonAudio(file: File | null, track?: Track): Audition {
  const vocals = file && track === 'vocals' ? separated.get(file)?.vocals : undefined
  return vocals ? { name: 'vocals', pcm: vocals } : { name: 'mix' }
}

export type AnalysisProps = {
  visible: boolean
  samples: Float32Array | null | undefined
  buffer?: AudioBuffer
  whole: boolean
  fallback: number
  practice: boolean
  onBusy: (job: 'split' | 'notes' | null) => void
  start: number
  end: number
  file: File
  listening: Track | null
  onTarget: (target: Audition) => void
  audition: (target: Audition) => void
  stopAudio: () => void
  reviewing: boolean
  onResult: (result: Analysis) => void
}

export function useAudioAnalysis({
  visible,
  samples,
  buffer,
  fallback,
  practice,
  onBusy,
  start,
  end,
  file,
  onTarget,
  audition,
  stopAudio,
  reviewing,
  onResult,
}: AnalysisProps) {
  const job = useRef<AbortController | null>(null)
  const started = useRef(0)

  const [phase, setPhase] = useState<{ key: string; values?: ProgressValues; track?: Track }>({
    key: 'launch',
  })
  const [stage, setStage] = useState<ModelStage>()
  const [elapsed, setElapsed] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const [splitting, setSplitting] = useState(false)
  const [queued, setQueued] = useState(false)
  const [stems, setStems] = useState<Stems>()
  const [selected, setSelected] = useState<Track | null>(null)
  const [error, setError] = useState('')
  const [showAll, setShowAll] = useState(false)
  const busy = progress !== null
  const from = Math.round(start * 22050)
  const to = Math.min(samples?.length ?? 0, Math.round(end * 22050))
  const channels = useMemo(() => {
    if (!stems || !samples) return []
    const present = presentTracks(stems, from, to)
    return (Object.keys(tracks) as Track[]).map((name) => ({
      name,
      active: name === 'mix' || present.includes(name),
      path: wavePath((name === 'mix' ? samples : stems[name]).subarray(from, to), 32),
    }))
  }, [stems, samples, from, to])
  const recommended = channels.find((c) => c.active && c.name !== 'drums')?.name ?? 'mix'
  const track = selected ?? recommended
  useEffect(() => {
    onTarget({ name: track, pcm: track === 'mix' ? undefined : stems?.[track] })
  }, [track, stems, onTarget])
  const hidden = channels.filter((c) => !c.active).length
  useEffect(() => {
    const cached = separated.get(file)
    if (buffer && cached) {
      setStems(cached)
      return
    }
    if (buffer && !stems && !practice && !reviewing && visible) {
      const timer = window.setTimeout(() => split(), 100)
      return () => window.clearTimeout(timer)
    }
  }, [buffer, file])
  useEffect(
    () => () => {
      job.current?.abort()
      onBusy(null)
    },
    [onBusy]
  )
  useEffect(() => {
    if (!visible) cancel()
  }, [visible])
  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(
      () => setElapsed(Math.floor((performance.now() - started.current) / 1000)),
      1000
    )
    return () => window.clearInterval(timer)
  }, [busy, splitting])
  useEffect(() => {
    if (!stems) return
    if (selected && channels.some((c) => c.name === selected && !c.active)) setShowAll(true)
    setError('')
    if (queued) {
      setQueued(false)
      transcribe(recommended)
    }
  }, [stems, from, to])

  function cancel() {
    job.current?.abort()
    job.current = null
    setProgress(null)
    setQueued(false)
    setSplitting(false)
    onBusy(null)
  }
  function source(name: Track) {
    return name === 'mix'
      ? samples!.subarray(from, to)
      : Float32Array.from(stems![name].subarray(from, to), (v) => v / 32768)
  }
  function waveUrl(name: Track) {
    const pcm = (name === 'mix' ? samples! : stems![name]).subarray(from, to)
    const data = waveData(pcm.length * 2, 22050)
    for (let i = 0; i < pcm.length; i++)
      data.setInt16(44 + i * 2, name === 'mix' ? Math.max(-1, Math.min(1, pcm[i])) * 32767 : pcm[i], true)
    return URL.createObjectURL(new Blob([data.buffer], { type: 'audio/wav' }))
  }
  function exportTrack() {
    const link = document.createElement('a')
    link.href = waveUrl(track)
    link.download = `FretLab-${tracks[track]}-${start.toFixed(2)}s-${end.toFixed(2)}s.wav`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  function listen(name: Track) {
    setError('')
    setSelected(name)
    audition({ name, pcm: name === 'mix' ? undefined : stems![name] })
  }

  function begin(isSplit: boolean) {
    const controller = new AbortController()
    job.current = controller
    started.current = performance.now()
    setProgress(isSplit ? -1 : 0)
    setStage(isSplit ? 'setup' : undefined)
    setElapsed(0)
    setError('')
    setSplitting(isSplit)
    onBusy(isSplit ? 'split' : 'notes')
    return controller
  }
  function report(label: string, percent: number, modelStage?: ModelStage, values?: ProgressValues) {
    setStage(modelStage)
    setPhase({ key: label, values })
    setProgress(percent)
  }
  async function split(bundle?: File) {
    if (!buffer || job.current) return
    if (!samples?.some((v) => Math.abs(v) > 0.0001)) {
      setError('silent')
      return
    }
    const controller = begin(true)
    setPhase({ key: 'launch' })
    try {
      const result = await separate(buffer, controller.signal, report, bundle)
      separated.set(file, result)
      setStems(result)
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof AnalysisError ? e.message : 'retry')
        setQueued(false)
      }
    } finally {
      if (job.current === controller) {
        job.current = null
        setProgress(null)
        setSplitting(false)
        onBusy(null)
      }
    }
  }
  async function transcribe(name: Track) {
    if (!samples || job.current) return
    stopAudio()
    const controller = begin(false)
    setPhase({ key: 'preparingTrack', track: name })
    try {
      const beat = channels.some((c) => c.name === 'drums' && c.active) ? source('drums') : source('mix')
      const result = await analyzeAudio(source(name), beat, name, fallback, controller.signal, report)
      onResult(result)
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof AnalysisError ? e.message : 'fail')
    } finally {
      if (job.current === controller) cancel()
    }
  }

  function toggleWeak() {
    if (showAll && !channels.some((c) => c.name === track && c.active)) {
      stopAudio()
      setSelected(null)
    }
    setShowAll(!showAll)
  }

  function loadBundle(bundle: File) {
    job.current?.abort()
    job.current = null
    split(bundle)
  }

  return {
    phase,
    stage,
    elapsed,
    progress,
    splitting,
    queued,
    setQueued,
    stems,
    error,
    showAll,
    toggleWeak,
    busy,
    channels,
    track,
    hidden,
    exportTrack,
    listen,
    cancel,
    split,
    transcribe,
    loadBundle,
  }
}
