import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Download, Headphones, Layers, ScanLine, Square } from 'lucide-react'
import type { Detection, RecognitionMessage } from './recognize'

export const tracks = {
  mix: '原音',
  melody: '旋律',
  backing: '伴奏',
  bass: '低音',
  percussion: '打击',
} as const
export type Track = keyof typeof tracks
type Stems = Record<Exclude<Track, 'mix'>, Float32Array>
type Result = RecognitionMessage | Stems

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

function recognitionWorker() {
  return new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
}

export default function AnalyzeAudio({
  visible,
  samples,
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
  start: number
  end: number
  solo: RefObject<HTMLAudioElement | null>
  beforeSolo: () => void
  rate: number
  reviewing: boolean
  onResult: (notes: Detection[], track: Track) => void
}) {
  const worker = useRef<Worker | null>(null)
  const recognizer = useRef<Worker | null>(null)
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
  const limit = end - start > 30.001
  const busy = progress !== null
  useEffect(
    () => () => {
      worker.current?.terminate()
      recognizer.current?.terminate()
    },
    []
  )
  useEffect(() => {
    if (!visible || !samples || limit) return
    // A/B changes remount this component. Let a drag settle before preloading.
    const prepare = window.setTimeout(() => {
      if (recognizer.current || worker.current) return
      try {
        const engine = recognitionWorker()
        engine.onerror = () => {
          engine.terminate()
          recognizer.current = null
        }
        recognizer.current = engine
      } catch {
        // Report unsupported workers on an explicit request.
      }
    }, 500)
    return () => window.clearTimeout(prepare)
  }, [samples, visible, limit])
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

  function selected(source: Track) {
    return source === 'mix'
      ? samples!.slice(Math.round(start * 22050), Math.round(end * 22050))
      : stems![source].slice()
  }
  function cancel() {
    if (worker.current === recognizer.current) recognizer.current = null
    worker.current?.terminate()
    worker.current = null
    setProgress(null)
  }
  function waveUrl(source: Track) {
    const pcm = selected(source)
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
  function analyze(split: boolean) {
    if (!samples) return
    solo.current?.pause()
    setError('')
    const pcm = selected(track)
    if (!pcm.some((v) => Math.abs(v) > 0.0001)) {
      setError('这段没有明显的声音，请更换音轨或重设 A 和 B。')
      return
    }
    function failed() {
      cancel()
      setError('分析引擎加载失败。请检查网络后重试，仍可手动记谱。')
    }
    try {
      const engine = split
        ? new Worker(new URL('./split.worker.ts', import.meta.url), { type: 'module' })
        : (recognizer.current ??= recognitionWorker())
      setElapsed(0)
      setPhase('载入识别引擎')
      worker.current = engine
      setProgress(0)
      setSplitting(split)
      engine.onerror = failed
      engine.onmessage = ({ data }: MessageEvent<Result>) => {
        if (worker.current !== engine) return
        if ('progress' in data) {
          if (data.phase) setPhase(data.phase)
          setProgress(split ? Math.round(data.progress * 100) : data.progress)
          return
        }
        if ('notes' in data) {
          worker.current = null
          setProgress(null)
        } else cancel()
        if ('error' in data) setError(data.error)
        else if ('melody' in data) {
          setStems(data)
          setTrack('melody')
        } else if (!data.notes.length)
          setError('没找到清晰的吉他音。试试选择原音，或截取一段没有人声和鼓点的独奏。')
        else {
          solo.current?.pause()
          onResult(data.notes, track)
        }
      }
      engine.postMessage({ samples: pcm, bass: track === 'bass' }, [pcm.buffer])
    } catch {
      failed()
    }
  }

  function status() {
    if (error) return error
    if (busy) {
      if (splitting) return '正在本机分轨 · ' + progress + '%'
      return (
        phase +
        (progress ? ' · ' + progress + '%' : '…') +
        '　' +
        elapsed +
        ' 秒' +
        (elapsed < 5
          ? ''
          : progress === 0
            ? ' · 首次加载需要联网。可先切到「写谱」，识别完成后点「查看识别结果」。'
            : ' · 可先切到「写谱」，识别会在后台继续。')
      )
    }
    if (samples === undefined) return '自动分析支持可解码的音频，最长 20 分钟、最大 60 MB。'
    if (limit) return '选段太长。点「取后 10 秒」从当前位置开始，或用 A 和 B 截取 30 秒以内的片段。'
    if (!samples) return '正在准备音频…'
    if (reviewing) return '正在预览识别谱。写入或放弃后可重新识别。'
    if (!stems) return '单把吉他可直接识别，多种乐器先分轨。试听识别谱后再决定是否写入。'
    if (track === 'percussion') return '跟着重拍数 1、2、3、4，试着找到小节开头。选其他音轨来识别音高。'
    if (track === 'bass') return '听重拍上的低音，猜一猜和弦根音，再用伴奏核对。低于 6 弦空弦的音会上移八度。'
    if (track === 'backing') return '留意伴奏在哪一拍换和弦，再对照低音轨。分轨可能串音。'
    if (track === 'melody')
      return '点音轨独听。旋律轨每格只取最清晰的一个音，可能串音。想保留和弦或核对漏音，请选原音。'
    return '点音轨独听并选中。频谱分离可能串音，请比较原音后再识别。'
  }

  return (
    <div className="tr-analyze">
      <audio ref={solo} onPlay={() => setListening(true)} onPause={() => setListening(false)} />
      <div className="tr-head">
        <div>
          <strong>{stems ? '分轨试听' : '自动扒谱'}</strong>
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
                <button className="tr-action" disabled={!samples || limit} onClick={() => analyze(true)}>
                  <Layers size={16} />
                  自动分轨
                </button>
              )}
              <button
                className="tr-action tr-primary"
                disabled={!samples || limit || track === 'percussion'}
                onClick={() => analyze(false)}
              >
                <ScanLine size={16} />
                {stems ? '识别' + tracks[track] + '轨' : '识别选段'}
              </button>
            </div>
          )
        )}
      </div>
      {busy && <progress aria-label="分析进度" max={100} value={progress || undefined} />}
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
