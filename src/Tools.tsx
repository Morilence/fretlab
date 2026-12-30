import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  AudioLines,
  CircleHelp,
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
      <div className="tl-header">
        <h1>练琴工具</h1>
        <div className="tl-tabs" role="navigation" aria-label="练琴工具">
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

function Metronome({ lesson }: { lesson?: number }) {
  const [rhythm, setRhythm] = useSaved(
    'metronome',
    {
      bpm: lesson === 4 ? 60 : lesson === 5 ? 56 : lesson === 22 ? 66 : 80,
      meter: 2,
      division: lesson === 4 || lesson === 5 ? 2 : 1,
      accents: [0],
    },
    lesson === undefined
  )
  const live = useRef(rhythm)
  const { bpm, meter, division, accents } = rhythm
  const { count, unit } = meters[meter]
  const { pos, playing, start, stop } = useTransport()
  const [taps, setTaps] = useState<number[]>([])
  useEffect(() => {
    if (!taps.length) return
    const id = window.setTimeout(() => setTaps([]), 2150)
    return () => window.clearTimeout(id)
  }, [taps])

  function run(next: typeof rhythm) {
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
          <h2>
            <Timer />
            节拍器
          </h2>
          <span className="tl-tag">
            {count}/{unit} 拍
          </span>
        </div>
        <div className="tl-speed">
          <button
            aria-label="减慢一拍"
            className="tl-step"
            disabled={bpm <= 30}
            onClick={() => change({ bpm: bpm - 1 })}
          >
            <Minus />
          </button>
          <div>
            <strong>{bpm}</strong>
            <span>BPM</span>
          </div>
          <button
            aria-label="加快一拍"
            className="tl-step"
            disabled={bpm >= 240}
            onClick={() => change({ bpm: bpm + 1 })}
          >
            <Plus />
          </button>
        </div>
        <div className="tl-range">
          <input
            type="range"
            aria-label="每分钟拍数"
            min={30}
            max={240}
            value={bpm}
            style={{
              background: 'linear-gradient(90deg, var(--tl-lime) ' + (bpm - 30) / 2.1 + '%, #404146 0)',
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
        <div className="tl-beats">
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              aria-label={'第 ' + (i + 1) + ' 拍重音'}
              aria-pressed={accents.includes(i)}
              data-active={Math.floor(pos / division) === i}
              onClick={() =>
                change({ accents: accents.includes(i) ? accents.filter((x) => x !== i) : [...accents, i] })
              }
            >
              {i + 1}
              <span>
                {Array.from({ length: division }, (_, j) => (
                  <i key={j} data-active={pos === i * division + j} />
                ))}
              </span>
            </button>
          ))}
        </div>
        <p className="tl-beat-tip">点击拍子切换重音，紫色为重音</p>
        <div className="tl-actions">
          <button className="tl-main" onClick={() => (playing ? stop() : run(rhythm))}>
            {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
            {playing ? '停止' : '开始'}
          </button>
          <button onClick={tap}>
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
          <h3>拍号</h3>
          <div className="tl-choices">
            {meters.map((m, i) => (
              <button
                key={i}
                aria-pressed={meter === i}
                onClick={() => i !== meter && change({ meter: i, accents: m.accents })}
              >
                {m.count}/{m.unit}
              </button>
            ))}
          </div>
          <p className="tl-sub">
            {unit === 8
              ? '这里以八分音符计速，每小节数六下。试着把它们分成两组，每组三下。'
              : '以四分音符为一拍，每小节 ' + count + ' 拍。跟着音乐连续点「跟拍定速」，就能估算速度。'}
          </p>
        </div>
        <div>
          <h3>每拍细分</h3>
          <div className="tl-choices tl-divisions">
            {['不细分', '二等分', '三等分', '四等分'].map((label, i) => (
              <button
                key={label}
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
        <div className="tl-tip">
          <h3>
            <CircleHelp />
            试着这样练
          </h3>
          <p>
            {division === 1
              ? '先把速度调到 60，每拍向下扫一次空弦。连续八小节都能让扫弦声盖住节拍声，再加快 5 BPM。'
              : division === 2
                ? '每拍响两声。第一声下扫，第二声上扫。脚只踩第一声，留意上下扫的间隔是否相同。'
                : division === 3
                  ? '一拍里均匀弹出三个音，按 6、5、4 弦的顺序循环。脚踩第一声，别把最后两声挤在一起。'
                  : '每拍四声，先跟着做下、上、下、上四次闷音扫弦，再让第一下扫响。保持右手摆动幅度一致。'}
          </p>
        </div>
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
  const [reading, setReading] = useState<number | null>(null)
  const end = useRef(() => {})
  const ignoreUntil = useRef(0)
  const { start, playing, stop } = useTransport()
  const target = strings[index]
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

  function reference() {
    if (playing) {
      stop()
      ignoreUntil.current = performance.now() + 180
      return
    }
    ignoreUntil.current = performance.now() + 2250
    setReading(null)
    start(1, 2.1, (_, at) => audio.note(target, at))
  }

  const status = playing
    ? '正在播放标准音'
    : mode === 'off'
      ? '可手动对音'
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
          <h2>
            <AudioLines />
            调音器
          </h2>
          <span className="tl-tag">A4 = 440 Hz</span>
        </div>
        <div className="tl-tuner" data-tuned={tuned}>
          <p>
            {index + 1} 弦目标音 · {hz(target).toFixed(2)} Hz
          </p>
          <strong>{pitch(target)}</strong>
          <b>{status}</b>
          <div className="tl-gauge">
            {Array.from({ length: 51 }, (_, i) => (
              <span key={i} />
            ))}
            {cents !== null && <i style={{ left: Math.min(100, Math.max(0, cents + 50)) + '%' }} />}
          </div>
          <div className="tl-scale">
            <span>−50</span>
            <span>0</span>
            <span>+50</span>
          </div>
          <div className="tl-reading">
            <span>{reading ? reading.toFixed(1) : '—'} Hz</span>
            <span>{cents === null ? '—' : (cents > 0 ? '+' : '') + cents} 音分</span>
          </div>
        </div>
        <div className="tl-actions">
          <button className="tl-main" onClick={mode === 'off' ? openMic : closeMic}>
            {mode === 'off' ? <Mic /> : <MicOff />}
            {mode === 'off' ? '开启麦克风' : mode === 'waiting' ? '取消' : '关闭麦克风'}
          </button>
          <button onClick={reference}>
            {playing ? <Square /> : <Volume2 />}
            {playing ? '停止示范' : '播放标准音'}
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
          <h3>选择要调的弦</h3>
          <div className="tl-strings">
            {[5, 4, 3, 2, 1, 0].map((i) => (
              <button
                key={i}
                aria-pressed={index === i}
                onClick={() => {
                  stop()
                  setIndex(i)
                  setReading(null)
                }}
              >
                <span>{i + 1} 弦</span>
                <i style={{ height: 1 + i * 0.65 }} />
                <b>{pitch(strings[i])}</b>
                <span>{hz(strings[i]).toFixed(2)} Hz</span>
              </button>
            ))}
          </div>
        </div>
        <div className="tl-tip">
          <h3>
            <CircleHelp />
            从最粗的 6 弦开始
          </h3>
          <p>
            先选弦，再单独拨响这根空弦，轻按住其余弦消音。指针靠近 0
            时，微调弦钮即可。若音差很大，先听标准音确认八度，避免过度拧紧。
          </p>
        </div>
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

function chordShapes(root: number, type: number) {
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

function Chords({ lesson, root: initialRoot = -1, type: initialType = -1 }: Defaults) {
  const diagram = useRef<HTMLElement>(null)
  const [root, setRoot] = useState(
    names[initialRoot] ? initialRoot : lesson === 8 ? 2 : lesson === 11 ? 7 : 0
  )
  const [type, setType] = useState(templates[initialType] ? initialType : lesson === 11 ? 2 : 0)
  const [shape, setShape] = useState(0)
  const [action, setAction] = useState<string | number>('')
  const { pos, playing, start, stop } = useTransport()
  const qualities = scales.slice(8, 13)
  const quality = qualities[type]
  const variants = chordShapes(root, type)
  const { frets, fingers, start: first } = variants[shape]
  const pitches = frets.map((fret, i) => (fret < 0 ? -1 : strings[5 - i] + fret))
  const notes = pitches.filter((n) => n >= 0)
  const highlight = !playing
    ? -1
    : typeof action === 'number'
      ? action
      : action === '扫弦'
        ? -2
        : pitches.indexOf(notes[pos])
  const barre = fingers.indexOf('1') !== fingers.lastIndexOf('1')
  const base = first || 1
  const x = (i: number) => 36 + i * 42
  const y = (fret: number) => 54 + (fret - base) * 45

  function sound(next: string | number) {
    if (playing && action === next && typeof next === 'string') return stop()
    setAction(next)
    if (typeof next === 'number') start(1, 1.6, (_, at) => audio.note(pitches[next], at, 1.5))
    else if (next === '扫弦') start(1, 2.2, (_, at) => strum(notes, at))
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
            {quality.steps.map((step) => (
              <span key={step}>
                <b>{spell(root, step)}</b>
                {degrees[step]}
              </span>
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
                    stroke={highlight === i || (highlight === -2 && fret >= 0) ? '#bdf765' : '#8b8d92'}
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
                      fill={highlight === i || highlight === -2 ? '#bdf765' : '#dddfe2'}
                    >
                      {spell(root, (pitches[i] - root) % 12)}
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
                  stroke="#bdf765"
                  strokeLinecap="round"
                />
              )}
              {frets.map(
                (fret, i) =>
                  fret > 0 && (
                    <g key={i}>
                      <circle cx={x(i)} cy={y(fret)} r="15" fill={highlight === i ? '#c6adff' : '#bdf765'} />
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
              <Fingerprint />
              指法提示
            </h3>
            <p>
              从左到右是 6 弦到 1 弦。
              <br />○ 空弦　× 不弹
            </p>
            <p>
              1 食指　2 中指
              <br />
              {'　'}3 无名指　4 小指
            </p>
            <p>
              {barre
                ? '绿色横条用食指横按，靠近品丝更省力。'
                : root === 0 && type === 2
                  ? '这个常用的 C7 按法省略了五音 G。试试切换到横按，听听区别。'
                  : '用指尖按弦，手指立起来，避免碰到相邻的弦。'}
            </p>
            <span>点击图中的琴弦试听</span>
          </div>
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
            和弦字典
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
          <h3>根音</h3>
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
                aria-pressed={i === type}
                onClick={() => {
                  stop()
                  setType(i)
                  setShape(0)
                }}
              >
                <b>
                  {names[root]}
                  {templates[i].suffix}
                </b>
                {q.name}
                <span>{q.steps.map((step) => degrees[step]).join(' · ')}</span>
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
