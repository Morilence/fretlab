import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  AudioLines,
  ChevronDown,
  Fingerprint,
  Grid3X3,
  Mic,
  MicOff,
  Minus,
  MousePointerClick,
  Play,
  Plus,
  SlidersHorizontal,
  Square,
  Timer,
  Volume2,
} from 'lucide-react'
import { audio } from './audio'
import { Term } from './Theory'
import {
  degrees,
  hz,
  names,
  pitch,
  scales,
  spell,
  strings,
  strum,
  touchPractice,
  useSaved,
  useTransport,
} from './music'
import './tools.css'

const tools = [
  { key: 'metro', label: '节拍器', Icon: Timer, page: Metronome },
  { key: 'tune', label: '调音器', Icon: AudioLines, page: Tuner },
  { key: 'chords', label: '和弦字典', Icon: Grid3X3, page: Chords },
]

type Defaults = { lesson?: number; root?: number; type?: number }

export default function Tools({ tab, ...defaults }: { tab: string } & Defaults) {
  const current = tools.find((tool) => tool.key === tab) ?? tools[0]
  return (
    <section className="tl-tools">
      <div className="page-heading">
        <h1>练琴工具</h1>
        <div className="view-tabs tl-tabs" role="navigation" aria-label="练琴工具">
          {tools.map(({ key, label, Icon }) => (
            <a
              key={key}
              href={'#/tools/' + key + (defaults.lesson === undefined ? '' : '?lesson=' + defaults.lesson)}
              aria-current={current.key === key ? 'page' : undefined}
            >
              <Icon size={17} />
              {label}
            </a>
          ))}
        </div>
      </div>
      <div className="tl-layout">
        <current.page {...defaults} />
      </div>
    </section>
  )
}

const meters = [
  { count: 2, unit: 4, accents: [0] },
  { count: 3, unit: 4, accents: [0] },
  { count: 4, unit: 4, accents: [0] },
  { count: 6, unit: 8, accents: [0, 3] },
]

const subdivisions = [
  {
    label: '不细分',
    countIn: [],
    tip: '速度调到 60，每拍向下扫一次空弦。连续八小节都能让扫弦声盖住节拍声，再加快 5 BPM。',
  },
  {
    label: '二等分',
    countIn: ['和'],
    tip: '跟着数「1 和 2 和」。数字下扫，「和」上扫。脚只踩数字，留意上下扫的间隔是否相同。',
  },
  {
    label: '三等分',
    countIn: ['哒', '哒'],
    tip: '一拍里均匀弹出三个音，按 6、5、4 弦的顺序循环。脚踩第一声，别把最后两声挤在一起。',
  },
  {
    label: '四等分',
    countIn: ['哒', '和', '哒'],
    tip: '每拍四声，先跟着做下、上、下、上四次闷音扫弦，再让第一下扫响。保持右手摆动幅度一致。',
  },
]

const rhythmExercises: Record<number, { bpm: number; division: number; title: string; tip: string }> = {
  4: {
    bpm: 60,
    division: 2,
    title: '用 5 弦空弦练四拍',
    tip: '第 1、3 拍各拨一次，第 2、4 拍各拨两次。脚只踩数字，连弹四小节。',
  },
  5: {
    bpm: 56,
    division: 2,
    title: '第 3 拍的下扫落空',
    tip: '跟着数「下、空、下、上、空、上、下、空」。右手保持下上交替，空拍也照常摆动。',
  },
  22: {
    bpm: 66,
    division: 1,
    title: '第二拍滑到 D',
    tip: '先逐拍拨响 3 弦 5 品和 7 品，再把第二下改成滑音。下一小节用击弦，保持 D 的落点不变。',
  },
}

// Both dials share a semicircle. Values run from the low end on the left to the high end on the right.
function Gauge({
  ticks,
  value,
  accents,
  division = 1,
}: {
  ticks: number
  value: number | null
  accents?: number[]
  division?: number
}) {
  return (
    <svg className="tl-dial" viewBox="0 0 400 200" aria-hidden="true">
      <path d="M 22 188 A 178 178 0 0 1 378 188" pathLength={100} />
      {!accents && <path className="tl-target" d="M 22 188 A 178 178 0 0 1 378 188" pathLength={100} />}
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const major = i % (accents ? division : 5) === 0
        return (
          <line
            key={i}
            x1="200"
            x2="200"
            y1="18"
            y2={major ? 32 : 24}
            transform={`rotate(${(i / ticks - 0.5) * 180} 200 188)`}
            className={major ? 'major' : ''}
          />
        )
      })}
      {accents?.map((beat) => (
        <path
          key={beat}
          className="tl-accent"
          d="M 22 188 A 178 178 0 0 1 378 188"
          pathLength={100}
          strokeDasharray={`${(100 * division) / ticks - 1} 100`}
          strokeDashoffset={-(100 * beat * division) / ticks - 0.5}
        />
      ))}
      {value !== null && (
        <g className="tl-needle" style={{ transform: `rotate(${(value - 0.5) * 180}deg)` }}>
          <line x1="200" x2="200" y1="10" y2="35" />
          <circle cx="200" cy="10" r="5" />
        </g>
      )}
    </svg>
  )
}

function Metronome({ lesson }: { lesson?: number }) {
  const preset = lesson === undefined ? undefined : rhythmExercises[lesson]
  const [rhythm, setRhythm] = useSaved(
    'metronome',
    {
      bpm: preset?.bpm ?? 80,
      meter: 2,
      division: preset?.division ?? 1,
      accents: [0],
    },
    lesson === undefined
  )
  const live = useRef(rhythm)
  const { pos, playing, start, stop } = useTransport()
  const [preview, setPreview] = useState(false)
  const comparing = preview && playing
  const { bpm, meter, division, accents } = comparing
    ? pos < 6
      ? { bpm: 72, meter: 1, division: 2, accents: [0] }
      : { bpm: 144, meter: 3, division: 1, accents: [0, 3] }
    : rhythm
  const { count, unit } = meters[meter]
  const subdivision = subdivisions[division - 1]
  const exercise = meter === 2 && preset?.division === division ? preset : undefined
  const tick = comparing ? pos % 6 : pos
  const accentLabel = accents.length
    ? '第 ' + [...accents].sort().map((i) => i + 1).join('、') + ' 拍加重'
    : '没有重音'
  const [taps, setTaps] = useState<number[]>([])
  useEffect(() => {
    if (!taps.length) return
    const id = window.setTimeout(() => setTaps([]), 2150)
    return () => window.clearTimeout(id)
  }, [taps])

  function run(next: typeof rhythm) {
    setPreview(false)
    start(
      meters[next.meter].count * next.division,
      () => 60 / live.current.bpm / next.division,
      (i, at) => {
        if (i % next.division) audio.drum('click', at, 0.27)
        else audio.drum(live.current.accents.includes(i / next.division) ? 'accent' : 'click', at)
      },
      true
    )
  }
  function compareMeters() {
    if (comparing) return stop()
    setPreview(true)
    // Keep all twelve eighth notes equally spaced so only the grouping changes.
    start(12, 60 / 144, (i, at) => {
      if (i === 0 || i === 6 || i === 9) audio.drum('accent', at)
      else audio.drum('click', at, i < 6 && i % 2 ? 0.27 : 0.8)
    })
  }
  function change(changes: Partial<typeof rhythm>) {
    const next = { ...rhythm, ...changes }
    live.current = next
    setRhythm(next)
    if (playing && (next.division !== division || next.meter !== meter)) run(next)
  }
  function tap() {
    const now = performance.now()
    const recent = [...taps.slice(-6), now]
    setTaps(recent)
    if (recent.length > 1) {
      const value = Math.round((60000 * (recent.length - 1)) / (now - recent[0]))
      change({ bpm: Math.max(30, Math.min(240, value)) })
    }
  }

  return (
    <>
      <section className="tl-panel tl-instrument">
        <div className="tl-title">
          <h2 className="tl-readout">
            <Timer />
            {comparing ? '重音对比' : playing ? '正在打拍' : '点数字切换重音'}
          </h2>
          <span className="tl-tag">
            {count}/{unit} 拍
          </span>
        </div>
        <div className="tl-speed">
          <button
            aria-label="降低 1 BPM"
            className="tl-step"
            disabled={comparing || bpm <= 30}
            onClick={() => change({ bpm: bpm - 1 })}
          >
            <Minus />
          </button>
          <div className="tl-face">
            <Gauge
              ticks={count * division}
              division={division}
              accents={accents}
              value={playing ? (tick + 0.5) / (count * division) : null}
            />
            <div className="tl-beats">
              {Array.from({ length: count }, (_, i) => (
                <button
                  key={i}
                  style={{
                    left: 50 + 32 * Math.sin(((i + 0.5) / count - 0.5) * Math.PI) + '%',
                    top: 94 - 64 * Math.cos(((i + 0.5) / count - 0.5) * Math.PI) + '%',
                  }}
                  aria-label={'第 ' + (i + 1) + ' 拍重音'}
                  disabled={comparing}
                  aria-pressed={accents.includes(i)}
                  data-active={Math.floor(tick / division) === i}
                  onClick={() =>
                    change({ accents: accents.includes(i) ? accents.filter((x) => x !== i) : [...accents, i] })
                  }
                >
                  {i + 1}
                  {division > 1 && (
                    <span>
                      {[i + 1, ...subdivision.countIn].map((syllable, j) => (
                        <i key={j} data-active={tick === i * division + j}>
                          {syllable}
                        </i>
                      ))}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="tl-tempo-value">
              <strong>{bpm}</strong>
              <Term
                topic="tempo"
                label="BPM"
                detail={`当前每分钟 ${bpm} 个${unit === 8 ? '八' : '四'}分音符。跟着旋律连续点「跟拍定速」，就能测出速度。`}
                onOpen={stop}
              />
            </div>
          </div>
          <button
            aria-label="提高 1 BPM"
            className="tl-step"
            disabled={comparing || bpm >= 240}
            onClick={() => change({ bpm: bpm + 1 })}
          >
            <Plus />
          </button>
        </div>
        <div className="tl-range">
          <input
            type="range"
            aria-label="每分钟拍数"
            disabled={comparing}
            min={30}
            max={240}
            value={bpm}
            style={{
              background: 'linear-gradient(90deg, var(--lime) ' + (bpm - 30) / 2.1 + '%, #404146 0)',
            }}
            onChange={(event) => change({ bpm: event.target.valueAsNumber })}
          />
          <div>
            <span>30</span>
            <span>100</span>
            <span>170</span>
            <span>240</span>
          </div>
        </div>
        <p className="tl-beat-tip">
          {comparing
            ? unit === 4
              ? '2 + 2 + 2　每两声踩一次脚'
              : '3 + 3　每三声踩一次脚'
            : `每小节 ${count * division} 声 · ${accentLabel}`}
        </p>
        <div className="tl-actions">
          <button className="tl-main" onClick={() => (playing ? stop() : run(rhythm))}>
            {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
            {playing ? '停止' : '开始'}
          </button>
          <button onClick={tap} disabled={comparing} title="跟着节拍连续点按来测速度">
            <MousePointerClick />
            {!taps.length ? '跟拍定速' : taps.length === 1 ? '再点一次' : '继续跟拍'}
          </button>
        </div>
      </section>
      <section className="tl-panel tl-options">
        <h2>
          <SlidersHorizontal />
          节奏设置
        </h2>
        <div>
          <h3>
            <Term
              topic="beat"
              label="拍号"
              onOpen={stop}
              detail={
                unit === 8
                  ? '6/8 拍按八分音符计速。每小节数六下，每三下合成一大拍，脚踩 1 和 4。'
                  : `${count}/4 拍每小节有 ${count} 拍，一拍是一个四分音符。点数字切换重音，紫色表示重音。`
              }
            />
          </h3>
          <div className="tl-choices">
            {meters.map((m, i) => (
              <button
                key={i}
                disabled={comparing}
                aria-pressed={meter === i}
                onClick={() => i !== meter && change({ meter: i, accents: m.accents })}
              >
                {m.count}/{m.unit}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3>
            <Term
              topic="subdivision"
              label={unit === 4 ? '每拍细分' : '每个八分音符再细分'}
              detail={`把一个${unit === 4 ? '四' : '八'}分音符分成 ${division} 份，现在每小节能听到 ${count * division} 声。`}
              onOpen={stop}
            />
          </h3>
          <div className="tl-choices tl-divisions">
            {subdivisions.map(({ label }, i) => (
              <button
                key={label}
                disabled={comparing}
                aria-pressed={division === i + 1}
                onClick={() => change({ division: i + 1 })}
              >
                <span>
                  {Array.from({ length: i + 1 }, (_, j) => (
                    <i key={j} />
                  ))}
                </span>
                {label}
              </button>
            ))}
          </div>
        </div>
        <details
          className="tl-tip"
          open={!!preset}
          onToggle={(e) => {
            if (!e.currentTarget.open && comparing) stop()
          }}
        >
          <summary>
            {comparing
              ? '为什么速度数字变了？'
              : exercise
                ? '本课练习 · ' + exercise.title
                : '跟拍练习与重音对比'}
            <ChevronDown size={16} />
          </summary>
          <p>
            {comparing
              ? '先按四分音符计速，再按八分音符计速，所以 72 变成 144。两小节一样长，示范结束后恢复你的设置。'
              : unit === 8
                ? `数「一二三、四五六」，脚只踩一和四。现在每个数字响 ${division} 声，每次踩脚之间均匀弹 ${division * 3} 下。`
                : (exercise ?? subdivision).tip}
          </p>
          <button className="tl-audition" onClick={compareMeters}>
            {comparing ? <Square /> : <Volume2 />}
            {comparing ? '停止示范' : '听重音对比'} · 3/4 → 6/8
          </button>
        </details>
      </section>
    </>
  )
}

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

function Tuner() {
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
      setError('这里无法访问麦克风。请在支持麦克风的 HTTPS 页面或本机服务中打开，也可以播放标准音来对音。')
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
        setError('麦克风已断开，请检查连接后重新开启。')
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
        reason instanceof DOMException && reason.name === 'NotAllowedError'
          ? '未获得麦克风权限。可在浏览器的网站设置中允许访问，或播放标准音手动对音。'
          : '麦克风暂时不可用，请检查设备是否已连接或被占用。你仍可以手动对音。'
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

  const status = playing
    ? '示范 · ' + (tuned ? '标准音' : offset < 0 ? '偏低 30 音分' : '偏高 30 音分')
    : mode === 'off'
      ? '拨空弦，和标准音比一比'
      : mode === 'waiting'
        ? '等待麦克风权限'
        : cents === null
          ? '请拨响 ' + (index + 1) + ' 弦'
          : tuned
            ? '已对准'
            : Math.abs(cents) > 150
              ? '请检查弦号与目标音'
              : cents < 0
                ? '偏低，稍微收紧'
                : '偏高，稍微放松'

  return (
    <>
      <section className="tl-panel tl-instrument">
        <div className="tl-title">
          <h2 className="tl-readout">
            <AudioLines />
            {playing ? '正在示范' : mode === 'on' ? '麦克风已开启' : '手动对音'}
          </h2>
          <span className="tl-tag">A4 = 440 Hz</span>
        </div>
        <div className="tl-tuner" data-tuned={tuned}>
          <div className="tl-face">
            <Gauge ticks={50} value={cents === null ? null : Math.min(1, Math.max(0, (cents + 50) / 100))} />
            <div className="tl-pitch-value">
              <p>{index + 1} 弦 · {hz(target).toFixed(2)} Hz</p>
              <strong>{pitch(target)}</strong>
              <b>{status}</b>
            </div>
            <div className="tl-scale">
              <span>−50</span>
              <span>0</span>
              <span>+50</span>
            </div>
          </div>
          <div className="tl-reading">
            {reading !== null && cents !== null && (
              <>
                <span>{reading.toFixed(1)} Hz</span>
                <span>{cents > 0 ? '+' : ''}{cents} 音分</span>
              </>
            )}
          </div>
        </div>
        <div className="tl-actions">
          <button className="tl-main" onClick={mode === 'off' ? openMic : closeMic}>
            {mode === 'off' ? <Mic /> : <MicOff />}
            {mode === 'off' ? '开启麦克风' : mode === 'waiting' ? '取消' : '关闭麦克风'}
          </button>
          <button onClick={() => reference(0)}>
            {playing && !offset ? <Square /> : <Volume2 />}
            {playing && !offset ? '停止示范' : '播放标准音'}
          </button>
        </div>
        <p className={error ? 'tl-error' : 'tl-beat-tip'}>
          {error || '声音只在当前设备分析，不录音、不上传。'}
        </p>
      </section>
      <section className="tl-panel tl-options">
        <h2>
          <SlidersHorizontal />
          标准调弦
        </h2>
        <div>
          <div className="tl-strings" aria-label="选择要调的弦">
            {[5, 4, 3, 2, 1, 0].map((i) => (
              <button
                key={i}
                aria-pressed={index === i}
                title={hz(strings[i]).toFixed(2) + ' Hz'}
                onClick={() => {
                  stop()
                  setIndex(i)
                  setReading(null)
                  ignoreUntil.current = performance.now() + 180
                }}
              >
                <span>{i + 1} 弦</span>
                <i style={{ height: 1 + i * 0.65 }} />
                <b>{pitch(strings[i])}</b>
                <small>{hz(strings[i]).toFixed(1)} Hz</small>
              </button>
            ))}
          </div>
          <p className="tl-sub">
            单拨 {index + 1} 弦空弦，轻触其余弦消音。音差大时先核对弦号和八度，避免过度拧紧。
          </p>
        </div>
        <details
          className="tl-tip"
          onToggle={(e) => {
            if (!e.currentTarget.open && playing && offset) reference(offset)
          }}
        >
          <summary>
            听辨偏差
            <ChevronDown size={16} />
          </summary>
          <p>
            先听偏离
            <Term
              topic="tuning"
              label="30 音分"
              detail={`同弦相邻两品相差一个半音，也就是 100 音分。先听偏了 30 音分的 ${pitch(target)}，再听标准音，看指针怎样回到 0。`}
              onOpen={stop}
            />
            的 {pitch(target)}，再听标准音。
          </p>
          <div className="tl-choices">
            {[-30, 30].map((detune) => (
              <button key={detune} className="tl-audition" onClick={() => reference(detune)}>
                {playing && offset === detune ? <Square /> : <Volume2 />}
                {playing && offset === detune ? '停止示范' : (detune < 0 ? '偏低' : '偏高') + ' → 标准'}
              </button>
            ))}
          </div>
        </details>
      </section>
    </>
  )
}

// From low E to high E, each template holds frets, open-shape fingers
// and the fingers to use when moving the same shape up the neck.
const templates = [
  { suffix: '', e: ['022100', '023100', '134211'], a: ['x02220', 'x01230', 'x12341'] },
  { suffix: 'm', e: ['022000', '023000', '134111'], a: ['x02210', 'x02310', 'x13421'] },
  { suffix: '7', e: ['020100', '020100', '131211'], a: ['x02020', 'x02030', 'x13141'] },
  { suffix: 'maj7', e: ['021100', '031200', '142311'], a: ['x02120', 'x02130', 'x13241'] },
  { suffix: 'm7', e: ['020000', '020000', '131111'], a: ['x02010', 'x02010', 'x13121'] },
]
const openShapes: Record<string, string[]> = {
  C: ['x32010', 'x32010'],
  C7: ['x32310', 'x32410'],
  Cmaj7: ['x32000', 'x32000'],
  D: ['xx0232', 'xx0132'],
  Dm: ['xx0231', 'xx0231'],
  D7: ['xx0212', 'xx0213'],
  Dmaj7: ['xx0222', 'xx0123'],
  Dm7: ['xx0211', 'xx0211'],
  Fmaj7: ['xx3210', 'xx3210'],
  G: ['320003', '210003'],
  G7: ['320001', '320001'],
  Gmaj7: ['320002', '320001'],
  B7: ['x21202', 'x21304'],
}

export function chordShapes(root: number, type: number) {
  const { suffix, e, a } = templates[type]
  const open = openShapes[names[root] + suffix]
  const patterns = [
    { pattern: e, start: (root + 8) % 12 },
    { pattern: a, start: (root + 3) % 12 },
  ]
  if (open) patterns.push({ pattern: open, start: 0 })
  return patterns
    .sort((x, y) => x.start - y.start)
    .map(({ pattern, start }) => ({
      frets: Array.from(pattern[0], (digit) => (digit === 'x' ? -1 : Number(digit) + start)),
      fingers: start ? pattern[2] : pattern[1],
      start,
    }))
}

const role: Record<number, string> = {
  0: '根音',
  3: '小三度',
  4: '大三度',
  7: '纯五度',
  10: '小七度',
  11: '大七度',
}

function changes(root: number, from: number[], to: number[]) {
  const parts = []
  for (const index of [1, 3]) {
    const before = from[index]
    const after = to[index]
    if (before === after) continue
    if (before === undefined) parts.push(`加上七音 ${spell(root, after)}`)
    else if (after === undefined) parts.push(`去掉七音 ${spell(root, before)}`)
    else {
      const tone = index === 1 ? '三音' : '七音'
      parts.push(`${tone} ${spell(root, before)} ${after > before ? '升' : '降'}半音到 ${spell(root, after)}`)
    }
  }
  return parts.join('，')
}

function Chords({ lesson, root: initialRoot = -1, type: initialType = -1 }: Defaults) {
  const diagram = useRef<HTMLElement>(null)
  const [root, setRoot] = useState(
    names[initialRoot] ? initialRoot : lesson === 8 ? 2 : lesson === 11 ? 7 : 0
  )
  const [type, setType] = useState(templates[initialType] ? initialType : lesson === 11 ? 2 : 0)
  const [previous, setPrevious] = useState([1, 0, 3, 2, 2][type])
  const [focus, setFocus] = useState<number | null>(null)
  const [shape, setShape] = useState(0)
  const [action, setAction] = useState<string | number>('')
  const { pos, playing, start, stop } = useTransport()
  const qualities = scales.slice(8, 13)
  const quality = qualities[type]
  const variants = chordShapes(root, type)
  const { frets, fingers, start: first } = variants[shape]
  const pitches = frets.map((fret, i) => (fret < 0 ? -1 : strings[5 - i] + fret))
  const steps = pitches.map((midi) => (midi < 0 ? -1 : (midi - root) % 12))
  const notes = pitches.filter((n) => n >= 0)
  const comparing = playing && action === '对比'
  const highlight =
    !playing || comparing || action === '省略音'
      ? -1
      : typeof action === 'number'
        ? action
        : action === '扫弦'
          ? -2
          : pitches.indexOf(notes[pos])
  const step = highlight >= 0 ? steps[highlight] : (focus ?? quality.steps[3] ?? quality.steps[1])
  const locations = frets.flatMap((fret, i) =>
    steps[i] === step ? [`${6 - i} 弦${fret === 0 ? '空弦' : ' ' + fret + ' 品'}`] : []
  )
  const barre = fingers.indexOf('1') !== fingers.lastIndexOf('1')
  const base = first || 1
  const x = (i: number) => 36 + i * 42
  const y = (fret: number) => 54 + (fret - base) * 45

  function sound(next: string | number) {
    if (playing && action === next && typeof next === 'string') return stop()
    setAction(next)
    if (typeof next === 'number') {
      setFocus(steps[next])
      start(1, 1.6, (_, at) => audio.note(pitches[next], at, 1.5, 0.86, 6 - next))
    } else if (next === '对比') {
      start(2, 2, (i, at) => {
        const chord = i === 0 ? qualities[previous] : quality
        strum(
          chord.steps.map((n) => notes[0] + n),
          at,
          1.25,
          0.7,
          0.2
        )
      })
    } else if (next === '扫弦') start(1, 2.2, (_, at) => strum(notes, at))
    else
      start(notes.length + 1, 0.45, (i, at) => {
        if (i < notes.length) audio.note(notes[i], at, 1.3)
      })
  }

  return (
    <>
      <section className="tl-panel tl-instrument" ref={diagram}>
        <div className="tl-title">
          <h2 className="tl-chord">
            <strong>
              {names[root]}
              {templates[type].suffix}
            </strong>
            {quality.name}
          </h2>
          <div className="tl-tones">
            {quality.steps.map((tone) => (
              <button
                key={tone}
                aria-label={`试听 ${spell(root, tone)} · ${role[tone]}`}
                aria-pressed={tone === step && !comparing}
                onClick={() => {
                  const index = steps.indexOf(tone)
                  if (index !== -1) return sound(index)
                  setFocus(tone)
                  setAction('省略音')
                  start(1, 1.6, (_, at) => audio.note(notes[0] + tone, at, 1.5))
                }}
              >
                <b>{spell(root, tone)}</b>
                {degrees[tone]}
              </button>
            ))}
          </div>
        </div>
        <div className="tl-fingering">
          <div className="tl-diagram">
            <svg viewBox="0 0 282 252" aria-label="和弦指法图">
              {[0, 1, 2, 3, 4].map((row) => (
                <g key={row}>
                  <line
                    x1="36"
                    x2="246"
                    y1={31.5 + 45 * row}
                    y2={31.5 + 45 * row}
                    stroke={row === 0 && !first ? '#e7e9e8' : '#66696e'}
                    strokeWidth={row === 0 && !first ? 6 : 2}
                  />
                  {row < 4 && (
                    <text x="10" y={y(row + base) + 5} fill="#abadb5">
                      {row + base}
                    </text>
                  )}
                </g>
              ))}
              {frets.map((fret, i) => (
                <g key={i}>
                  <line
                    x1={x(i)}
                    x2={x(i)}
                    y1="32"
                    y2="212"
                    stroke={
                      highlight === i || (highlight === -2 && fret >= 0)
                        ? 'var(--lime)'
                        : steps[i] === step
                          ? 'var(--purple)'
                          : '#8b8d92'
                    }
                    strokeWidth={3.6 - i * 0.46}
                  />
                  {fret <= 0 && (
                    <text x={x(i)} y="18" fill={fret ? '#858890' : '#f6f6f6'} fontSize="20">
                      {fret ? '×' : '○'}
                    </text>
                  )}
                  {fret >= 0 && (
                    <text
                      x={x(i)}
                      y="238"
                      fontWeight={650}
                      fontSize="17"
                      fill={
                        highlight === i || highlight === -2
                          ? 'var(--lime)'
                          : steps[i] === step
                            ? 'var(--purple)'
                            : '#dddfe2'
                      }
                    >
                      {spell(root, steps[i])}
                    </text>
                  )}
                </g>
              ))}
              {barre && (
                <line
                  x1={x(fingers.indexOf('1'))}
                  x2={x(fingers.lastIndexOf('1'))}
                  y1={y(base)}
                  y2={y(base)}
                  strokeWidth="29"
                  stroke="var(--lime)"
                  strokeLinecap="round"
                />
              )}
              {frets.map(
                (fret, i) =>
                  fret > 0 && (
                    <g key={i}>
                      <circle
                        cx={x(i)}
                        cy={y(fret)}
                        r="15"
                        fill={steps[i] === step ? 'var(--purple)' : 'var(--lime)'}
                      />
                      <text x={x(i)} y={y(fret) + 5} fontSize="16" fontWeight={750} fill="#17200d">
                        {fingers[i]}
                      </text>
                    </g>
                  )
              )}
            </svg>
            {pitches.map(
              (midi, i) =>
                midi >= 0 && (
                  <button
                    key={i}
                    style={{ left: ((x(i) - 21) / 282) * 100 + '%' }}
                    aria-label={'试听 ' + (6 - i) + ' 弦 ' + pitch(midi, spell(root, (midi - root) % 12))}
                    onClick={() => sound(i)}
                  />
                )
            )}
          </div>
          <div className="tl-guide">
            <h3>
              <b>{spell(root, step)}</b>
              <Term
                topic={step === 0 ? 'root' : step === 7 ? 'chordTone' : step > 7 ? 'seventh' : 'third'}
                label={role[step]}
                root={root}
                pitches={step ? [notes[0], notes[0] + step] : notes}
                detail={
                  `${names[root]}${templates[type].suffix} 的构成音是 ${quality.steps.map((n) => spell(root, n)).join('、')}。` +
                  (step
                    ? `从 ${names[root]} 到 ${spell(root, step)} 相差 ${step} 个半音，在同一根弦上相隔 ${step} 品。`
                    : '')
                }
                onOpen={stop}
              />
            </h3>
            <div className="tl-interval" aria-label={`与根音相隔 ${step} 个半音`}>
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} data-tone={quality.steps.includes(i)} data-selected={step === i} />
              ))}
            </div>
            <p>{step ? '与根音相隔 ' + step + ' 个半音' : '和弦的起点'}</p>
            <p>{locations.join('、') || '此按法省略该音，点音名可单听。'}</p>
            {!!locations.length && <p>点琴弦或音名试听</p>}
            <details>
              <summary>
                <Fingerprint size={16} />
                指法提示
                <ChevronDown size={16} />
              </summary>
              <p>
                从左至右是 6 弦到 1 弦。
                <br />○ 空弦　× 不弹
              </p>
              <p>
                1 食指　2 中指
                <br />3 无名指　4 小指
              </p>
              <p>
                {barre
                  ? '用食指沿绿色横条横按，靠近品丝更省力。'
                  : root === 0 && type === 2
                    ? '这个 C7 按法省略了五音 G。切换到横按，听听区别。'
                    : '用指尖按弦，手指立起来，避免碰到相邻的弦。'}
              </p>
            </details>
          </div>
        </div>
        <div className="tl-study">
          <button className="tl-audition" onClick={() => sound('对比')}>
            {comparing ? <Square /> : <Volume2 />}
            {comparing ? '停止' : '对比'}
            <b data-playing={comparing && pos === 0}>
              {names[root]}
              {templates[previous].suffix}
            </b>
            →
            <b data-playing={comparing && pos === 1}>
              {names[root]}
              {templates[type].suffix}
            </b>
          </button>
          {changes(root, qualities[previous].steps, quality.steps)}
        </div>
        <div className="tl-actions">
          {['扫弦', '分解'].map((item, i) => (
            <button key={item} className={i ? '' : 'tl-main'} onClick={() => sound(item)}>
              {playing && action === item ? (
                <Square fill="currentColor" />
              ) : i ? (
                <AudioLines />
              ) : (
                <Play fill="currentColor" />
              )}
              {playing && action === item ? '停止' : '试听'}
              {item}
            </button>
          ))}
        </div>
      </section>
      <section className="tl-panel tl-options">
        <div className="tl-chord-header">
          <h2>
            <Grid3X3 />
            选和弦
          </h2>
          <button
            className="tl-view-chord"
            onClick={() => diagram.current?.scrollIntoView({ block: 'start' })}
          >
            看 {names[root]}
            {templates[type].suffix} 指法 <ArrowUp size={15} />
          </button>
        </div>
        <div>
          <h3>
            <Term topic="root" label="根音" root={root} pitches={notes} onOpen={stop} />
          </h3>
          <div className="tl-roots">
            {names.map((name, i) => (
              <button
                key={name}
                aria-pressed={i === root}
                onClick={() => {
                  stop()
                  setRoot(i)
                  setShape(0)
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3>和弦类型</h3>
          <div className="tl-types">
            {qualities.map((q, i) => (
              <button
                key={q.name}
                title={q.steps.map((step) => degrees[step]).join(' · ')}
                aria-pressed={i === type}
                onClick={() => {
                  stop()
                  if (i !== type) setPrevious(type)
                  setFocus(null)
                  setType(i)
                  setShape(0)
                }}
              >
                <b>
                  {names[root]}
                  {templates[i].suffix}
                </b>
                {q.name}
                <span>{q.steps.map((n) => degrees[n]).join('　')}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3>按法</h3>
          <div className="tl-choices">
            {variants.map(({ start: fret }, i) => (
              <button
                key={fret}
                aria-pressed={shape === i}
                onClick={() => {
                  stop()
                  setShape(i)
                }}
              >
                {fret ? fret + ' 品横按' : '开放和弦'}
              </button>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
