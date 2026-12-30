import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Headphones, Layers, ScanLine, Square } from 'lucide-react'
import {
  analyzeAudio,
  separate,
  presentTracks,
  tracks,
  type Analysis,
  type ModelStage,
  type Stems,
  type Track,
} from './analysis'

// Mono 16-bit PCM for both practice recordings and isolated track playback.
export function waveData(size: number, rate: number) {
  const data = new DataView(new ArrayBuffer(44 + size))
  data.setUint32(0, 0x52494646)
  data.setUint32(4, 36 + size, true)
  data.setUint32(8, 0x57415645)
  data.setUint32(12, 0x666d7420)
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  data.setUint32(36, 0x64617461)
  data.setUint32(40, size, true)
  return data
}

export function wavePath(samples: Float32Array | Int16Array, bars: number) {
  const peaks = Array.from({ length: bars }, (_, i) => {
    const end = ((i + 1) * samples.length) / bars
    let peak = 0
    for (let x = Math.floor((i * samples.length) / bars); x < end; x++) {
      peak = Math.max(peak, Math.abs(samples[x]))
    }
    return peak
  })
  const max = Math.max(0.01, ...peaks)
  return peaks
    .map((peak, i) => {
      const h = Math.round((peak / max) * 35) + 1
      return `M${i * 4 + 2} ${40 - h}v${2 * h}`
    })
    .join('')
}

const separated = new WeakMap<File, Stems>()
export type Audition = { name: Track; pcm?: Int16Array }

export default function AnalyzeAudio({
  visible,
  samples,
  buffer,
  whole,
  fallback,
  practice,
  onBusy,
  start,
  end,
  file,
  listening,
  onTarget,
  audition,
  stopAudio,
  reviewing,
  onResult,
}: {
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
}) {
  const job = useRef<AbortController | null>(null)
  const started = useRef(0)
  const modelPicker = useRef<HTMLInputElement>(null)
  const [phase, setPhase] = useState('')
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
  function report(label: string, percent: number, modelStage?: ModelStage) {
    setStage(modelStage)
    setPhase(label)
    setProgress(percent)
  }
  async function split(bundle?: File) {
    if (!buffer || job.current) return
    if (!samples?.some((v) => Math.abs(v) > 0.0001)) {
      setError('这段没有明显的声音，请检查录音。')
      return
    }
    const controller = begin(true)
    setPhase('启动本机分轨')
    try {
      const result = await separate(buffer, controller.signal, report, bundle)
      separated.set(file, result)
      setStems(result)
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : '分轨失败，仍可识别原音。')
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
    setPhase('准备识别' + tracks[name])
    try {
      const beat = channels.some((c) => c.name === 'drums' && c.active) ? source('drums') : source('mix')
      const result = await analyzeAudio(source(name), beat, name, fallback, controller.signal, report)
      onResult(result)
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '识别失败，请重试。')
    } finally {
      if (job.current === controller) cancel()
    }
  }
  function status() {
    if (error) return error
    if (busy)
      return (
        phase +
        ' · ' +
        elapsed +
        ' 秒' +
        (queued ? ' · 完成后' + (whole ? '扒整曲' : '扒选段') : '') +
        (elapsed >= 6 ? ' · 可先写谱，离开扒谱页会取消' : '')
      )
    if (samples === undefined) return '自动分析支持可解码的音频，最长 20 分钟、最大 60 MB。'
    if (!samples) return '正在准备音频…'
    if (reviewing) return '可切换试听。重新识别前请先保存或放弃预览。'
    if (practice) return '先试着写谱，再核对答案。'
    if (!stems) return '可重新分轨，或直接识别单件乐器的录音。'
    if (track === 'drums') return '鼓轨用于听节奏和自动测速，不生成吉他品位。'
    if (track === 'vocals') return '点音轨切换试听。人声里可能包含和声。'
    if (track === 'bass') return '留意低音在哪一拍变化。低于吉他音域的音会升一个八度。'
    if (track === 'piano') return '钢琴轨容易混入其他乐器，先试听确认，再将音符转成吉他指法。'
    return '点击音轨试听，选择要转成六线谱的声部。分轨可能串音。'
  }
  return (
    <div className="tr-analyze">
      <div className="tr-head">
        <div>
          <strong>
            {busy
              ? stage === 'setup'
                ? '准备分轨'
                : (stage === 'download' ? '下载模型' : splitting ? 'AI 分轨' : '扒谱') +
                  ' · ' +
                  progress +
                  '%'
              : stems
                ? '分轨试听 · ' + (6 - hidden) + ' 条候选音轨'
                : '自动扒谱'}
          </strong>
          <p className={error ? 'tr-warning' : 'tr-status'} role="status">
            {status()}
          </p>
        </div>
        <div className="tr-group">
          {buffer && !practice && !stems && (!busy || stage === 'download') && (
            <>
              <input
                hidden
                ref={modelPicker}
                type="file"
                accept=".fretmodel"
                onChange={(event) => {
                  const bundle = event.target.files?.[0]
                  event.target.value = ''
                  if (!bundle) return
                  job.current?.abort()
                  job.current = null
                  split(bundle)
                }}
              />
              <button className="tr-action" onClick={() => modelPicker.current?.click()}>
                加载本地模型
              </button>
            </>
          )}
          {busy ? (
            <>
              <button className="tr-action" onClick={cancel}>
                <Square size={13} />
                {splitting ? '取消分轨' : '取消识别'}
              </button>
              {splitting && !queued && (
                <button
                  className="tr-reset"
                  onClick={() => {
                    cancel()
                    transcribe('mix')
                  }}
                >
                  直接扒原音
                </button>
              )}
              {splitting && !queued && (
                <button
                  className="tr-action tr-primary"
                  onClick={() => {
                    setQueued(true)
                  }}
                >
                  <ScanLine size={16} />
                  {whole ? '一键整曲扒谱' : '分轨后扒选段'}
                </button>
              )}
            </>
          ) : (
            <>
              {stems && (
                <button className="tr-action" onClick={exportTrack}>
                  <Download size={15} />
                  导出{tracks[track]} WAV
                </button>
              )}
              {!reviewing && (
                <>
                  {!practice && !stems && (
                    <button className="tr-action" disabled={!buffer} onClick={() => split()}>
                      <Layers size={16} />
                      自动分轨
                    </button>
                  )}
                  {track !== 'drums' && (
                    <button
                      className="tr-action tr-primary"
                      disabled={!samples}
                      onClick={() => transcribe(track)}
                    >
                      <ScanLine size={16} />
                      {practice ? '识别选段' : (whole ? '整曲' : '选段') + '扒' + tracks[track]}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
      {busy && <progress aria-label="分析进度" max={100} value={progress < 0 ? undefined : progress} />}
      {stems && (
        <>
          <div className="tr-stems">
            {channels
              .filter((c) => c.active || showAll)
              .map(({ name, path, active }) => (
                <button
                  key={name}
                  className="tr-action"
                  aria-pressed={track === name}
                  disabled={busy}
                  onClick={() => listen(name)}
                >
                  {listening === name ? <Square size={13} fill="currentColor" /> : <Headphones size={14} />}
                  {tracks[name]}
                  {!active ? ' · 弱' : ''}
                  <svg aria-hidden width="60" height="24" viewBox="0 0 128 80" preserveAspectRatio="none">
                    <path d={path} stroke="currentColor" strokeWidth="2.7" />
                  </svg>
                </button>
              ))}
          </div>
          {hidden > 0 && (
            <button
              className="tr-weak"
              disabled={busy}
              onClick={() => {
                if (showAll && !channels.some((c) => c.name === track && c.active)) {
                  stopAudio()
                  setSelected(null)
                }
                setShowAll(!showAll)
              }}
            >
              {showAll ? '收起弱轨' : '已忽略 ' + hidden + ' 条弱轨 · 展开核对'}
            </button>
          )}
        </>
      )}
    </div>
  )
}
