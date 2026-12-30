import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Download, Headphones, Layers, ScanLine, Square } from 'lucide-react'
import { analyzeAudio, tracks, type Analysis, type Mode, type Stems, type Track } from './analysis'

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

export function wavePath(samples: Float32Array, bars: number) {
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

export default function AnalyzeAudio({
  visible,
  samples,
  side,
  whole,
  fallback,
  practice,
  onBusy,
  start,
  end,
  solo,
  beforeSolo,
  rate,
  reviewing,
  onResult,
}: {
  visible: boolean
  samples: Float32Array | null | undefined
  side?: Float32Array
  whole: boolean
  fallback: number
  practice: boolean
  onBusy: (busy: boolean) => void
  start: number
  end: number
  solo: RefObject<HTMLAudioElement | null>
  beforeSolo: () => void
  rate: number
  reviewing: boolean
  onResult: (result: Analysis) => void
}) {
  const job = useRef<AbortController | null>(null)
  const [phase, setPhase] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const [splitting, setSplitting] = useState(false)
  const [stems, setStems] = useState<Stems | null>(null)
  const channels = useMemo(() => {
    if (!stems || !samples) return null
    const original = samples.subarray(Math.round(start * 22050), Math.round(end * 22050))
    return (Object.keys(tracks) as Track[]).map((name) => ({
      name,
      path: wavePath(name === 'mix' ? original : stems[name], 32),
    }))
  }, [stems, samples, start, end])
  const [track, setTrack] = useState<Track>('mix')
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')
  const busy = progress !== null
  useEffect(
    () => () => {
      job.current?.abort()
      onBusy(false)
    },
    [onBusy]
  )
  useEffect(() => {
    if (!busy) return
    const start = performance.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [busy])
  useEffect(() => {
    if (!visible) cancel()
  }, [visible])
  useEffect(() => {
    const player = solo.current
    return () => {
      if (player) {
        player.pause()
        URL.revokeObjectURL(player.src)
      }
    }
  }, [solo])
  useEffect(() => {
    if (solo.current) solo.current.playbackRate = rate
  }, [rate, solo])

  function cancel() {
    job.current?.abort()
    job.current = null
    onBusy(false)
    setProgress(null)
  }
  function waveUrl(source: Track) {
    const pcm =
      source === 'mix'
        ? samples!.subarray(Math.round(start * 22050), Math.round(end * 22050))
        : stems![source]
    const data = waveData(pcm.length * 2, 22050)
    for (let i = 0; i < pcm.length; i++)
      data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true)
    return URL.createObjectURL(new Blob([data.buffer], { type: 'audio/wav' }))
  }
  function exportTrack() {
    const link = document.createElement('a')
    link.href = waveUrl(track)
    link.download = `FretLab-${tracks[track]}-${start.toFixed(2)}s-${end.toFixed(2)}s.wav`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  function listen(source: Track) {
    const player = solo.current
    if (!player) return
    player.pause()
    setError('')
    if (source === track && listening) return
    beforeSolo()
    setTrack(source)
    URL.revokeObjectURL(player.src)
    player.src = waveUrl(source)
    player.playbackRate = rate
    player.play().catch((err) => {
      if (err.name !== 'AbortError') setError('这段声音无法播放，请重选一段。')
    })
  }
  async function analyze(mode: Mode) {
    if (!samples) return
    beforeSolo()
    solo.current?.pause()
    const controller = new AbortController()
    job.current = controller
    setError('')
    setElapsed(0)
    setPhase('载入识别引擎')
    setProgress(0)
    setSplitting(mode === 'split')
    onBusy(true)
    const from = Math.round(start * 22050)
    const to = Math.round(end * 22050)
    try {
      const result = await analyzeAudio(
        mode,
        samples.subarray(from, to),
        side?.subarray(from, to),
        stems,
        track,
        fallback,
        controller.signal,
        (label, percent) => {
          setPhase(label)
          setProgress(percent)
        }
      )
      if ('melody' in result) {
        setStems(result)
        setTrack('melody')
      } else onResult(result)
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '分析失败，请重试。')
    } finally {
      if (job.current === controller) {
        job.current = null
        onBusy(false)
        setProgress(null)
      }
    }
  }

  function status() {
    if (error) return error
    if (busy)
      return phase + ' · ' + elapsed + ' 秒' + (elapsed < 5 ? '' : '　可切到「写谱」，离开扒谱页将取消分析。')
    if (samples === undefined) return '自动分析支持可解码的音频，最长 20 分钟、最大 60 MB。'
    if (!samples) return '正在准备音频…'
    if (reviewing) return '正在预览识别谱。写入或放弃后可重新识别。'
    if (!stems)
      return practice
        ? '先自己试着记谱，再用识别结果核对。'
        : whole
          ? '自动分轨、测速，再生成主旋律六线谱。单把吉他或和弦可选「识别原音」。'
          : '只分析 A 到 B。点「重置」可恢复整曲。'
    if (track === 'percussion') return '跟着重拍数 1、2、3、4，试着找到小节开头。选其他音轨来识别音高。'
    if (track === 'bass') return '听重拍上的低音，猜一猜和弦根音，再用伴奏核对。低于 6 弦空弦的音会上移八度。'
    if (track === 'backing') return '留意伴奏在哪一拍换和弦，再对照低音轨。分轨可能串音。'
    if (track === 'melody')
      return '点音轨独听。旋律轨每格选一个音，可能串音。想保留和弦或核对漏音，请选原音。'
    return '点音轨独听并选中。频谱分离可能串音，请比较原音后再识别。'
  }

  return (
    <div className="tr-analyze">
      <audio ref={solo} onPlay={() => setListening(true)} onPause={() => setListening(false)} />
      <div className="tr-head">
        <div>
          <strong>
            {busy
              ? (splitting ? '分轨中' : '扒谱中') + ' · ' + progress + '%'
              : stems
                ? '分轨试听'
                : '自动扒谱'}
          </strong>
          <p className={error ? 'tr-warning' : 'tr-status'} role="status">
            {status()}
          </p>
        </div>
        {stems && (
          <button
            className="tr-action"
            onClick={exportTrack}
            title={'原速导出' + tracks[track] + '轨 · 22.05 kHz 单声道'}
          >
            <Download size={15} />
            导出所选轨 · WAV
          </button>
        )}
        {busy ? (
          <button className="tr-action" onClick={cancel}>
            <Square size={13} />
            取消{splitting ? '分轨' : '识别'}
          </button>
        ) : (
          !reviewing && (
            <div className="tr-group">
              {!stems && (
                <button className="tr-action" disabled={!samples} onClick={() => analyze('split')}>
                  <Layers size={16} />
                  自动分轨
                </button>
              )}
              <button
                className={stems || practice ? 'tr-action tr-primary' : 'tr-action'}
                disabled={!samples || track === 'percussion'}
                onClick={() => analyze('track')}
              >
                <ScanLine size={16} />
                {stems ? '识别' + tracks[track] + '轨' : practice ? '识别选段' : '识别原音'}
              </button>
              {!stems && !practice && (
                <button className="tr-action tr-primary" disabled={!samples} onClick={() => analyze('auto')}>
                  <ScanLine size={16} />
                  {whole ? '一键整曲扒谱' : '选段扒旋律'}
                </button>
              )}
            </div>
          )
        )}
      </div>
      {busy && <progress aria-label="分析进度" max={100} value={progress} />}
      {channels && (
        <div className="tr-stems">
          {channels.map(({ name, path }) => (
            <button
              key={name}
              className="tr-action"
              aria-pressed={track === name}
              disabled={busy}
              onClick={() => listen(name)}
            >
              {track === name && listening ? (
                <Square size={13} fill="currentColor" />
              ) : (
                <Headphones size={14} />
              )}
              {tracks[name]}
              <svg aria-hidden width="78" height="24" viewBox="0 0 128 80" preserveAspectRatio="none">
                <path d={path} stroke="currentColor" strokeWidth="2.7" />
              </svg>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
