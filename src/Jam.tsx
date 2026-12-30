import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  ChevronDown,
  Circle,
  Download,
  Drum,
  Guitar,
  Minus,
  Plus,
  Radio,
  Repeat2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { audio } from './audio'
import { degrees, names, scales, spell, strings, strum, touchPractice, useSaved, useTransport } from './music'
import { Modal, PlayIcon, Select } from './ui'
import { Term } from './Theory'
import { Board, type Spot } from './Board'
import TabScore from './TabScore'
import './practice.css'
import './jam.css'

const grooves = [
  {
    title: '小调律动',
    scale: 0,
    root: 9,
    bpm: 72,
    pattern: [
      [0, 9],
      [5, 9],
      [7, 9],
      [0, 9],
    ],
    tip: '试着只弹 A、C、D 三个音。前两小节弹一句，停一拍，再用相似的节奏回答。',
  },
  {
    title: '明亮流行',
    scale: 2,
    root: 0,
    bpm: 92,
    pattern: [
      [0, 8],
      [7, 8],
      [9, 9],
      [5, 8],
    ],
    tip: '先跟着底鼓弹和弦根音。第二轮把每小节的最后一拍留空，听听旋律如何呼吸。',
  },
  {
    title: '蓝调摇摆',
    scale: 4,
    root: 4,
    bpm: 86,
    pattern: [
      [0, 10],
      [5, 10],
      [0, 10],
      [7, 10],
    ],
    tip: '让降五级作为过渡音，滑向五级就停下来。跟着踩镲的长短节奏找摇摆感。',
  },
  {
    title: '原声慢练',
    scale: 2,
    root: 7,
    bpm: 66,
    pattern: [
      [0, 8],
      [5, 8],
      [7, 10],
      [0, 8],
    ],
    tip: '在第一个和弦上想一个短句，接着换一个起始音，保留原来的节奏。',
  },
]
const lessons: Record<number, (typeof grooves)[number]> = {
  14: {
    ...grooves[0],
    title: '本课伴奏',
    pattern: Array(4).fill([0, 9]),
    tip: '句中换三种节奏，每次都停在同一个音上，听听结尾怎样带来安定感。',
  },
  15: {
    ...grooves[0],
    title: '本课伴奏',
    bpm: 68,
    scale: 3,
    pattern: [
      [3, 8],
      [0, 9],
      [3, 8],
      [0, 9],
    ],
    tip: '开头三拍保持一样，最后一拍跟着低音换落点，听听调性中心怎么变。',
  },
  20: {
    ...grooves[0],
    title: '本课伴奏',
    bpm: 78,
    pattern: Array(4).fill([0, 9]),
    tip: '前两拍弹相同的音，第三拍换结尾，第四拍不拨弦。听听哪句像提问，哪句像回答。',
  },
  21: {
    ...grooves[0],
    title: '本课伴奏',
    scale: 3,
    pattern: [
      [0, 9],
      [5, 9],
      [0, 9],
      [5, 9],
    ],
    tip: '先只弹两个目标音。熟悉后切换到第二轮，比较走两品和走一品时，换和弦的感觉有什么不同。',
  },
}
type Take = { tick: number; spot: Spot }[]
type Pick = { spot: Spot; bar: number; step: number }
type Solos = Record<string, { take: Take; undo?: Take }>
type Pass = 'backing' | 'record' | 'replay'
const numerals: Record<number, string> = { 0: 'I', 3: '♭III', 5: 'IV', 7: 'V', 9: 'VI' }
const roles: Record<number, string> = { 0: '根音', 3: '三音', 4: '三音', 7: '五音', 10: '七音' }
const beats = [0, 1, 2, 3]
const channels = [
  { title: '鼓组', Icon: Drum },
  { title: '贝斯', Icon: AudioLines },
  { title: '吉他', Icon: Guitar },
]

export default function Jam({ lesson }: { lesson?: number }) {
  const standalone = lesson === undefined
  const [preset, choose] = useSaved('jamPreset', 0, standalone)
  const custom = lesson === undefined ? undefined : lessons[lesson]
  const styles = custom ? [custom, ...grooves.slice(1)] : grooves
  const g = styles[preset]
  const track = !standalone && preset === 0 ? 'lesson' + lesson : preset
  const [root, setRoot] = useSaved('jamRoot', g.root, standalone)
  const [bpm, setBpm] = useSaved('jamBpm', g.bpm, standalone)
  const [mix, setMix] = useSaved('mix', [true, true, true], standalone)
  const layers = useRef(mix)
  const tempo = useRef(bpm)
  const [index, setIndex] = useState(0)
  const [soloFocus, setSoloFocus] = useState(-1)
  const [pass, setPass] = useState<Pass>('backing')
  const [captured, setCaptured] = useState(false)
  const [mixOpen, setMixOpen] = useState(false)
  const [theoryOpen, setTheoryOpen] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [display, setDisplay] = useState<'音名' | '级数' | '跟随和弦'>('音名')
  const [targetsOnly, setTargetsOnly] = useState(true)
  const [second, setSecond] = useState(false)
  const [reached, setReached] = useState<number[]>([])
  const [picked, setPicked] = useState<Pick>()
  const [previous, setPrevious] = useState<Pick>()
  const [confirm, setConfirm] = useState<'delete' | 'redo'>()
  const [bars, setBars] = useSaved('jamBars', lesson === 23 ? 8 : 4, standalone)
  const [solos, setSolos] = useSaved<Solos>('solos', {})
  const slot = `${track}-${root}-${bars}`
  const { take, undo } = solos[slot] ?? { take: [] }
  const [dub, dubbing] = useState(true)
  const takeRef = useRef<Take>([])
  const hear = useRef(true)
  const downbeat = useRef(0)
  const lab = useRef<HTMLDivElement>(null)
  const t = useTransport()
  const ticks = bars * 24
  const lead = pass === 'record' ? 24 : 0
  const record = t.playing && pass === 'record' && t.step < ticks + lead
  const countIn = record && t.step < lead
  const empty = pass === 'record' && !record && !captured
  const replay = t.playing && !record && !empty && pass !== 'backing'
  const currentTick = t.playing ? (t.step - lead) % ticks : soloFocus
  const bar = t.playing ? Math.max(0, Math.floor(currentTick / 24)) : index
  const atBeat = Math.floor(currentTick / 6)
  const steps = useMemo(() => {
    if (record || !take.length) return []
    const score = Array.from({ length: ticks }, (): number[][] => [])
    for (const { tick, spot } of take) score[tick].push([spot.s + 1, spot.f])
    return score
  }, [record, take, ticks])
  // An empty pass should neither overwrite nor silently replay the previous solo.
  useEffect(() => {
    if (empty && t.playing) t.stop()
  }, [empty, t.playing, t.stop])
  const chords = g.pattern.map(([offset, kind]) => {
    const key = (root + offset) % 12
    const low = key >= 4 ? key + 24 : key + 36
    const tonic = spell(root, offset)
    const label = tonic + (kind === 9 ? 'm' : kind === 10 ? '7' : '')
    const notes = scales[kind].steps.map((s) => low + 12 + s)
    const numeral = numerals[offset]
    const degree = kind === 9 ? numeral.toLowerCase() : kind === 10 ? numeral + '7' : numeral
    const tones = scales[kind].steps.map((i) => spell(key, i, tonic))
    return { key, low, label, notes, tones, degree, offset, kind }
  })
  const chord = chords[bar % 4]
  const next = chords[(bar + 1) % 4]
  const scale = scales[g.scale]
  const plan = preset === 0 && lesson !== undefined ? lessonPlan(lesson, root, second) : undefined
  const goalIndex = plan ? bar % plan.targets.length : 0
  const target = plan?.targets[goalIndex]
  const upcoming = plan?.targets[(bar + 1) % plan.targets.length]
  const following = !plan && display === '跟随和弦'
  const canReview = !t.playing && plan && reached.length === plan.targets.length
  const preview = !t.playing && soloFocus >= 0
  const current = picked && Math.floor(picked.step / 24) === Math.floor(t.step / 24) ? picked : undefined
  const hit = current && current.step + 12 > t.step ? current.spot : undefined
  // Keep even a short attack visible for one beat, but never carry it into another chord.
  const sounding =
    replay && dub
      ? steps
          .slice(Math.max(bar * 24, currentTick - 5), currentTick + 1)
          .reverse()
          .find((group) => group.length)
      : preview
        ? steps[currentTick]
        : undefined
  const active = hit ? [hit] : sounding?.map(([s, f]) => ({ s: s - 1, f }))
  const focus = active?.[0] ?? current?.spot
  function describe(spot: Spot, c: typeof chord) {
    const pitch = (strings[spot.s] + spot.f) % 12
    const distance = (pitch - root + 12) % 12
    const interval = (pitch - c.key + 12) % 12
    const tone = scales[c.kind].steps.indexOf(interval)
    const inScale = scale.steps.includes(distance)
    const name = inScale && !following ? spell(root, distance) : (c.tones[tone] ?? names[pitch])
    const role =
      tone >= 0
        ? `${c.label} 的${roles[interval]}${inScale ? '' : '，在音阶外'}`
        : g.scale === 4 && distance === 6
          ? '蓝调音'
          : `${inScale ? '在音阶内，' : ''}不在 ${c.label} 里`
    return { name, distance, tone, role }
  }
  const played = focus && describe(focus, chord)
  const onTarget = target && focus && target.s === focus.s && target.f === focus.f
  const last = current ? previous : (picked ?? previous)
  const review = last && describe(last.spot, chords[last.bar % 4])
  const trace = record && !captured ? [] : take
  const stopLabel = countIn ? '取消预备' : record ? '停止录制' : replay ? '停止回放' : '停止伴奏'
  function releaseNote() {
    if (picked) setPrevious(picked)
    setPicked(undefined)
  }
  function run(mode: Pass) {
    const capture = mode === 'record'
    setPreparing(false)
    setPass(mode)
    setCaptured(false)
    releaseNote()
    setSoloFocus(-1)
    setIndex(0)
    takeRef.current = capture ? [] : take
    tempo.current = bpm
    hear.current = true
    dubbing(true)
    if (capture) {
      requestAnimationFrame(() => {
        const panel = lab.current
        if (
          panel &&
          (panel.getBoundingClientRect().bottom > window.innerHeight || panel.getBoundingClientRect().top < 0)
        ) {
          panel.scrollIntoView({ block: panel.offsetHeight > window.innerHeight ? 'start' : 'center' })
        }
      })
    }
    const countIn = capture ? 24 : 0
    t.start(
      ticks,
      () => 10 / tempo.current,
      (_, at, step) => {
        const elapsed = step - countIn
        if (elapsed < 0) {
          if (elapsed % 6 === 0) audio.drum(elapsed === -24 ? 'accent' : 'click', at)
          return
        }
        if (elapsed === 0) downbeat.current = at
        const tick = elapsed % ticks
        const beat = 60 / tempo.current
        const c = chords[Math.floor(tick / 24) % 4]
        const within = tick % 24
        const half = preset === 2 ? 4 : 3
        const b = Math.floor(within / 6)
        const part = within % 6
        if (layers.current[0]) {
          if (part === 0 || part === half) audio.drum('hat', at, part === 0 ? 0.48 : 0.3)
          if (part === 0) audio.drum(b % 2 ? 'snare' : 'kick', at, b % 2 ? 0.5 : 0.8)
          if (preset === 1 && within === 9) audio.drum('kick', at, 0.48)
        }
        if (layers.current[1] && part === 0 && (b % 2 === 0 || preset === 2))
          audio.bass(c.low + (b % 2 === 1 ? 7 : 0), at, beat * (preset === 2 ? 0.82 : 1.52), 0.65)
        if (layers.current[2]) {
          if (preset === 3 && part === 0) {
            audio.note(c.notes[b] ?? c.notes[1], at, beat * 1.6, 0.52, undefined, 'acoustic')
          } else if (custom && preset === 0) {
            if (part === 0) strum(c.notes, at, beat * 0.9, 0.36, 0.016, 'acoustic')
          } else if (
            preset !== 3 &&
            (within === 0 || within === 12 || within === 6 + half || within === 18 + half)
          )
            strum(
              within % 6 ? c.notes.slice(1).reverse() : c.notes,
              at,
              beat * (within % 6 ? 0.3 : 0.82),
              within % 6 ? 0.28 : 0.41,
              0.015,
              'acoustic'
            )
        }
        if (mode !== 'backing' && (!capture || elapsed >= ticks) && hear.current)
          for (const { spot, tick: time } of takeRef.current) {
            if (time === tick) audio.note(strings[spot.s] + spot.f, at, beat * 1.3, 0.95, spot.s + 1)
          }
      },
      true
    )
  }
  function stop(keepComparison = false) {
    t.stop()
    if (keepComparison && current && !countIn) setPicked({ ...current, step: -1 })
    else releaseNote()
    setSoloFocus(-1)
    setIndex(bar)
    if (countIn) setPass('backing')
  }
  function reset() {
    stop()
    setPrevious(undefined)
    setReached([])
    setIndex(0)
    setPass('backing')
  }
  function changeTempo(next: number) {
    tempo.current = next
    setBpm(next)
  }
  function captureNote(spot: Spot) {
    setSoloFocus(-1)
    if (picked) setPrevious(picked)
    setPicked({ spot, step: t.step, bar })
    if (!countIn && target?.s === spot.s && target.f === spot.f && !reached.includes(goalIndex))
      setReached([...reached, goalIndex])
    if (!record || countIn) return
    const tick = Math.max(0, Math.min(ticks - 1, Math.round(((audio.now() - downbeat.current) * bpm) / 10)))
    // Only replace a saved take on the first note, retaining one undo level.
    const played = takeRef.current
    const data = [...played.filter((n) => n.tick !== tick || n.spot.s !== spot.s), { tick, spot }]
    takeRef.current = data
    setCaptured(true)
    setSolos((previous) => {
      const saved = previous[slot]
      const undo = !played.length && saved?.take.length ? saved.take : saved?.undo
      return { ...previous, [slot]: { take: data, undo } }
    })
  }
  function selectChord(i: number) {
    stop()
    setIndex(i + (bar >= 4 ? 4 : 0))
    touchPractice()
    strum(chords[i].notes)
  }
  function playGrid(tick: number) {
    stop()
    touchPractice()
    setIndex(Math.floor(tick / 24))
    setSoloFocus(tick)
    const at = audio.now() + 0.035
    for (const [s, f] of steps[tick]) audio.note(strings[s - 1] + f, at, (60 / bpm) * 1.3, 0.95, s)
  }
  function restore() {
    if (!undo) return
    reset()
    setSolos({ ...solos, [slot]: { take: undo } })
  }
  return (
    <div className="jam">
      <div className="page-heading">
        <h1>即兴伴奏</h1>
        {lesson === undefined && (
          <a className="text-link" href="#/courses/20">
            跟课练习
            <ArrowRight size={16} />
          </a>
        )}
        {plan?.rounds && (
          <div className="seg jam-rounds">
            {plan.rounds.map((label, i) => (
              <button
                key={label}
                aria-pressed={Number(second) === i}
                className={Number(second) === i ? 'on' : ''}
                onClick={() => {
                  if (Number(second) === i) return
                  if (t.playing) releaseNote()
                  else {
                    stop()
                    setIndex(0)
                  }
                  setReached([])
                  setSecond(i === 1)
                }}
              >
                {i ? '第二轮' : '第一轮'} · {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="jam-deck" ref={lab}>
        <section className="mixer">
          <div className="row spaced jam-settings">
            <div className="row">
              <button className="primary" onClick={() => (t.playing ? stop(true) : run('backing'))}>
                <PlayIcon active={t.playing} />
                {t.playing ? stopLabel : '播放伴奏'}
              </button>
              <div className="tempo row">
                <button
                  className="icon"
                  disabled={bpm <= 45 || record}
                  aria-label="降低速度"
                  onClick={() => changeTempo(bpm - 1)}
                >
                  <Minus size={16} />
                </button>
                <label>
                  {bpm} <small>BPM</small>
                  <input
                    type="range"
                    aria-label="速度"
                    min="45"
                    max="160"
                    value={bpm}
                    disabled={record}
                    onChange={(e) => changeTempo(+e.target.value)}
                  />
                </label>
                <button
                  className="icon"
                  disabled={bpm >= 160 || record}
                  aria-label="加快速度"
                  onClick={() => changeTempo(bpm + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
            <div className="row">
              {record ? (
                <span className="select">{plan ? '本课伴奏' : g.title}</span>
              ) : (
                <Select
                  label="伴奏风格"
                  options={styles.map((style, i) => (lesson === 23 && i === 0 ? '本课伴奏' : style.title))}
                  value={preset}
                  onChange={(i) => {
                    reset()
                    if (display === '跟随和弦' && i === 0 && lesson !== undefined) setDisplay('音名')
                    choose(i)
                    setRoot(styles[i].root)
                    setBpm(styles[i].bpm)
                  }}
                />
              )}
              <span className="muted">调性</span>
              {record ? (
                <span className="select">{names[root]}</span>
              ) : (
                <Select
                  options={names.map((name, n) =>
                    [4, 8].some((size) => solos[`${track}-${n}-${size}`]?.take.length) && n !== root
                      ? name + ' · 已录'
                      : name
                  )}
                  label="选择调性"
                  value={root}
                  onChange={(v) => {
                    reset()
                    setRoot(v)
                  }}
                />
              )}
              <button className="outline" aria-expanded={mixOpen} onClick={() => setMixOpen(!mixOpen)}>
                <SlidersHorizontal size={16} />
                {mix.every(Boolean) ? '混音' : mix.some(Boolean) ? '部分静音' : '全部静音'}
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
          {mixOpen && (
            <div className="row tracks">
              {channels.map(({ title, Icon }, i) => (
                <button
                  key={i}
                  aria-pressed={mix[i]}
                  className={mix[i] ? 'outline' : 'outline off'}
                  onClick={() => {
                    layers.current = mix.map((enabled, k) => (k === i ? !enabled : enabled))
                    setMix(layers.current)
                  }}
                >
                  <Icon size={16} />
                  {title}
                  {mix[i] ? <Volume2 size={14} /> : <VolumeX size={14} />}
                </button>
              ))}
            </div>
          )}
          <div className="chords" aria-label="和弦进行">
            {chords.map((c, i) => (
              <button
                key={i}
                title={`${t.playing ? '停止伴奏并' : ''}试听 ${c.label} · ${c.degree} 级 · ${c.tones.join(' · ')}`}
                aria-current={bar % 4 === i && !countIn ? 'step' : undefined}
                aria-label={`第 ${i + (bar >= 4 ? 5 : 1)} 小节 · ${c.label} · ${c.degree} 级 · ${c.tones.join(' ')}`}
                className={bar % 4 === i && !countIn ? 'playing-chord' : ''}
                disabled={record}
                onClick={() => selectChord(i)}
              >
                <strong>{c.label}</strong>
                <span className="jam-degree">{c.degree}</span>
                <span className="jam-voicing">
                  {c.tones.map((name, j) => (
                    <span key={j} data-sounding={bar % 4 === i && played?.tone === j}>
                      {name}
                    </span>
                  ))}
                </span>
                <span className="jam-pulse">
                  {beats.map((beat) => (
                    <i
                      key={beat}
                      data-state={
                        t.playing && !countIn && bar % 4 === i
                          ? beat === atBeat % 4
                            ? 'now'
                            : beat < atBeat % 4
                              ? 'past'
                              : undefined
                          : undefined
                      }
                    />
                  ))}
                </span>
              </button>
            ))}
          </div>
        </section>
        <section className="jam-lab">
          <div className="row spaced jam-settings">
            <div className="row">
              <h2 className="row">
                <Radio size={21} color="var(--lime)" />
                {record ? (
                  names[root] + ' ' + scale.name
                ) : (
                  <Term
                    topic={g.scale === 4 ? 'blues' : g.scale === 0 ? 'pentatonic' : 'key'}
                    root={root}
                    label={names[root] + ' ' + scale.name}
                    detail={
                      g.scale === 4
                        ? `${spell(root, 6)} 是 ${names[root]} 布鲁斯音阶里的 ♭5（降五级），比五级 ${spell(root, 7)} 低一品。在同一根弦上试试 4 → ♭5 → 5，最后一个音停长一点。`
                        : `${scale.steps.map((i) => spell(root, i)).join('、')} 组成 ${names[root]} ${scale.name}。先按顺序听一遍，再切到「级数」，找出不同弦上的 1。`
                    }
                    pitches={scale.steps.map((i) => root + 48 + i)}
                    onOpen={() => stop(true)}
                  />
                )}
              </h2>
              <div className="seg">
                {plan && (
                  <button
                    className={targetsOnly ? 'on' : ''}
                    aria-pressed={targetsOnly}
                    onClick={() => {
                      setTargetsOnly(true)
                      setDisplay('音名')
                    }}
                  >
                    本课落点
                  </button>
                )}
                {(['音名', '级数', '跟随和弦'] as const).map((label) => {
                  if (plan && label === '跟随和弦') return null
                  const selected = !(plan && targetsOnly) && display === label
                  return (
                    <button
                      key={label}
                      className={selected ? 'on' : ''}
                      aria-pressed={selected}
                      title={label === '跟随和弦' ? '只显示当前和弦的构成音，换和弦时自动更新' : undefined}
                      onClick={() => {
                        setDisplay(label)
                        setTargetsOnly(false)
                      }}
                    >
                      {plan && label === '音名' ? '全部音名' : label}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="row recorder">
              {empty && !take.length && <span className="muted">本轮未录入音符</span>}
              {!record && !take.length && !!undo?.length && (
                <button className="text-link" onClick={restore}>
                  <Undo2 size={14} />
                  撤销移除
                </button>
              )}
              {replay && (
                <button
                  className={'outline jam-mute' + (!dub ? ' muted' : '')}
                  aria-pressed={!dub}
                  onClick={() => {
                    hear.current = !dub
                    dubbing(!dub)
                  }}
                >
                  {dub ? <Volume2 size={16} /> : <VolumeX size={16} />}
                  {dub ? '静音独奏' : '取消静音'}
                </button>
              )}
              {!t.playing && take.length > 0 && (
                <button className="outline jam-replay" onClick={() => run('replay')}>
                  <PlayIcon active={false} size={13} /> 回放独奏
                </button>
              )}
              {!record && !replay && (
                <button
                  className="outline jam-record"
                  aria-expanded={preparing}
                  onClick={() => setPreparing(!preparing)}
                >
                  <Circle color="#ff805f" fill="#ff805f" size={12} />
                  {take.length ? '重新录制' : '录一轮'}
                  <ChevronDown size={16} />
                </button>
              )}
            </div>
          </div>
          {preparing && (
            <div className="row jam-prepare">
              <span>预备四拍后录下点按的音符，录满自动回放。</span>
              <Select
                label="录制长度"
                options={[4, 8].map(
                  (size) =>
                    size +
                    ' 小节' +
                    (size !== bars && solos[`${track}-${root}-${size}`]?.take.length ? ' · 已录' : '')
                )}
                value={bars === 4 ? 0 : 1}
                onChange={(n) => {
                  reset()
                  setBars(n ? 8 : 4)
                }}
              />
              <button
                className="outline jam-record"
                onClick={() => {
                  if (take.length) {
                    stop()
                    setConfirm('redo')
                  } else run('record')
                }}
              >
                开始录制
              </button>
            </div>
          )}
          {(record || take.length > 0) && (
            <div className={'jam-timeline' + (record ? ' recording' : '')}>
              <div className="jam-status">
                <strong role="status">
                  {countIn ? (
                    <>
                      预备 <b key={atBeat}>{-atBeat}</b>
                    </>
                  ) : record ? (
                    <>
                      <i />
                      录制中 · {trace.length} 音
                    </>
                  ) : replay ? (
                    <>
                      <Repeat2 size={15} />
                      {dub ? '循环回放' : '独奏已静音'}
                    </>
                  ) : t.playing ? (
                    '仅播放伴奏'
                  ) : empty ? (
                    '本轮未录入音符'
                  ) : (
                    '独奏已保存 · ' + take.length + ' 音'
                  )}
                </strong>
                <span>
                  {countIn
                    ? '倒数结束后开始'
                    : t.playing
                      ? `第 ${bar + 1} / ${bars} 小节 · 第 ${(atBeat % 4) + 1} 拍`
                      : empty
                        ? '已保留上一版独奏'
                        : '下方可看谱'}
                </span>
              </div>
              <div className="jam-measures">
                {Array.from({ length: bars }, (_, i) => (
                  <div className={'jam-measure' + (i === bar ? ' current' : '')} key={i}>
                    <div>
                      <span>{i + 1}</span>
                      {chords[i % 4].label}
                    </div>
                    <div className="jam-lane">
                      {trace.map(
                        ({ tick, spot }) =>
                          Math.floor(tick / 24) === i && (
                            <i
                              key={tick + '-' + spot.s}
                              style={{
                                left: (((tick % 24) + 0.5) / 24) * 100 + '%',
                                top: ((spot.s + 0.5) / 6) * 100 + '%',
                              }}
                            />
                          )
                      )}
                      {i === bar && currentTick >= 0 && (
                        <b style={{ left: (((currentTick % 24) + 0.5) / 24) * 100 + '%' }} />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="jam-coach">
            <div className="jam-response">
              {target && focus && played ? (
                <>
                  <b>{onTarget ? `指位正确 · 目标第 ${target.beat} 拍` : played.name + ' · ' + played.role}</b>
                  {onTarget
                    ? target.hint
                    : target.name === played.name
                      ? `音名对了，换到 ${target.s + 1} 弦 ${target.f} 品。`
                      : `试试 ${target.s + 1} 弦 ${target.f} 品的 ${target.name}。`}
                  {!t.playing && !canReview && onTarget && (
                    <button className="text-link" onClick={() => selectChord((bar + 1) % 4)}>
                      下一小节 →
                    </button>
                  )}
                </>
              ) : target ? (
                <>
                  <b className="jam-target">
                    {chord.label} · 第 {target.beat} 拍弹 {target.name}
                  </b>
                  {target.s + 1} 弦 {target.f} 品
                  {upcoming && upcoming !== target && ` → 下一小节在 ${next.label} 上弹 ${upcoming.name}`}
                </>
              ) : focus && played ? (
                <>
                  <b>
                    {played.name} · {focus.s + 1} 弦 {focus.f} 品 · {degrees[played.distance]} 级
                  </b>
                  {played.role}
                  {g.scale === 4 && played.distance === 6
                    ? `，往上半音到 ${spell(root, 7)} 试试。`
                    : played.tone >= 0
                      ? '，试着在这里停两拍。'
                      : `，接一个 ${chord.tones[0]} 试试。`}
                </>
              ) : following ? (
                <>
                  <b>{chord.label} · {chord.tones.join('　')}</b>
                  只点亮和弦音。先弹根音 {chord.tones[0]}，换到 {next.label} 后找 {next.tones[0]}。
                </>
              ) : last && review && chords[last.bar % 4].label !== chord.label ? (
                `换到 ${chord.label}，再弹一次 ${last.spot.s + 1} 弦 ${last.spot.f} 品的 ${review.name}，听听有什么不同。`
              ) : g.scale === 4 ? (
                `试试蓝调音 ${spell(root, 6)}（♭5），往右一品到 ${spell(root, 7)}（5）。`
              ) : (
                <>
                  <b>{chord.label} · 弹 {chord.tones[0]}</b>
                  换到 {next.label} 时试试 {next.tones[0]}。{!t.playing && '点上方和弦可单独试听。'}
                </>
              )}
              {canReview && <a href={`#/courses/${lesson}?quiz=1`}>回课后小测 →</a>}
            </div>
            {last && review && (
              <div className="jam-review">
                <b title={`${last.spot.s + 1} 弦 ${last.spot.f} 品`}>上次 · {review.name}</b>
                {review.role}
                {!t.playing && (
                  <button
                    className="text-link"
                    onClick={() => {
                      touchPractice()
                      audio.stop()
                      strum(chords[last.bar % 4].notes, undefined, 1.4, 0.35, 0.026, 'acoustic')
                      const { s, f } = last.spot
                      audio.note(strings[s] + f, audio.now() + 0.25, 1.3, 0.86, s + 1)
                    }}
                  >
                    <Volume2 size={14} /> 复听
                  </button>
                )}
              </div>
            )}
          </div>
          <Board
            root={following ? chord.key : root}
            tonic={following ? chord.tones[0] : undefined}
            mode={following ? chord.kind : g.scale}
            frets={Math.max(12, ...take.map((n) => n.spot.f))}
            numbered={display === '级数'}
            onPick={captureNote}
            playing={replay}
            follow
            active={active}
            target={target}
            positions={plan && targetsOnly ? plan.targets : undefined}
          />
          <div className="row spaced board-bottom">
            <div className="legend">
              {!(plan && targetsOnly) && (
                <>
                  <span>
                    <i />
                    {following ? '根音 ' + chord.tones[0] : '主音 ' + names[root]}
                  </span>
                  <span>
                    <i />
                    {following ? '其他和弦音' : '其他音阶音'}
                  </span>
                </>
              )}
              {target && (
                <span className="jam-goal-dot">
                  <i />
                  本课目标 {target.name}
                </span>
              )}
            </div>
            <button
              className="text-link jam-theory-toggle"
              aria-expanded={theoryOpen}
              onClick={() => setTheoryOpen(!theoryOpen)}
            >
              <BookOpen size={17} />
              和弦拆解与练法
              <ChevronDown size={16} />
            </button>
          </div>
          {theoryOpen && (
            <div className="jam-detail">
              <div className="row spaced">
                <div className="row jam-tones">
                  <strong>{chord.label}</strong>
                  {chord.tones.map((name, i) => {
                    const goal = target?.name === name
                    const spot = goal ? target : landing(chord.notes[i])
                    const role = roles[scales[chord.kind].steps[i]]
                    return (
                      <button
                        key={i}
                        className={i === played?.tone ? 'selected' : ''}
                        data-target={goal ? '' : undefined}
                        title={`${name} · ${spot.s + 1} 弦 ${spot.f} 品`}
                        onClick={() => {
                          touchPractice()
                          if (!t.playing) {
                            audio.stop()
                            strum(chord.notes, undefined, 1.2, 0.35, 0.026, 'acoustic')
                          }
                          captureNote(spot)
                          audio.note(strings[spot.s] + spot.f, undefined, 1.4, 0.86, spot.s + 1)
                        }}
                      >
                        <b>{name}</b> {role}
                      </button>
                    )
                  })}
                </div>
                {!record && (
                  <div className="row">
                    <Term
                      topic="degree"
                      label={chord.degree + ' 级怎么读？'}
                      root={root}
                      pitches={chords.map((c) => 48 + root + c.offset)}
                      detail={`以 ${names[root]} 为 1，${chord.label} 的根音 ${chord.tones[0]} 在 ${degrees[chord.offset]} 级，所以记作 ${chord.degree}。这里小写表示小三和弦，大写表示大三和弦，后面加 7 表示属七和弦。听听这四个根音。`}
                      onOpen={() => stop(true)}
                    />
                    <span>·</span>
                    <Term
                      topic={chord.kind === 10 ? 'seventh' : 'triad'}
                      root={chord.key}
                      tonic={chord.tones[0]}
                      label={chord.label + ' 是什么和弦？'}
                      detail={`${chord.label} 是${scales[chord.kind].name}，把 ${chord.tones.join('、')} 合起来就能听见它。试着只弹其中一个音，等下一小节和弦变了，听听同一个音还稳不稳。`}
                      pitches={chord.notes}
                      onOpen={() => stop(true)}
                    />
                    <span>·</span>
                    <Term
                      topic="chordTone"
                      label="落点怎么选？"
                      root={chord.key}
                      tonic={chord.tones[0]}
                      detail={
                        target
                          ? `${chord.label} 由 ${chord.tones.join('、')} 组成。${target.hint} 先听和弦根音，再听目标音 ${target.name}，感受它们的关系。`
                          : `${chord.tones[0]} 是 ${chord.label} 的根音，三音 ${chord.tones[1]} 比它高 ${scales[chord.kind].steps[1]} 个半音。先听 ${chord.tones[1]} 回到 ${chord.tones[0]}，再跟着伴奏弹这两个音，留两拍空白。`
                      }
                      pitches={
                        target
                          ? [chord.notes[0], strings[target.s] + target.f]
                          : [chord.notes[1] + 12, chord.notes[0] + 12]
                      }
                      onOpen={() => stop(true)}
                    />
                  </div>
                )}
              </div>
              <p>
                {plan && plan.prompt + ' '}
                {plan && lesson === 23
                  ? '按每小节的目标先录一遍。回听时找出最喜欢的两小节，试着只看六线谱重弹。'
                  : !plan && preset === 0 && root !== 9
                    ? '先在高音弦上挑三个亮起的音，每两小节弹一句，最后落到绿色主音。'
                    : g.tip}
              </p>
            </div>
          )}
        </section>
      </div>
      {steps.length > 0 && (
        <section className="panel jam-score">
          <div className="row spaced">
            <h2>我的独奏 · {take.length} 音</h2>
            <div className="row jam-actions">
              {undo?.length ? (
                <button className="text-link" onClick={restore}>
                  <Undo2 size={15} />
                  撤销重录
                </button>
              ) : null}
              <button
                className="text-link"
                onClick={() =>
                  exportSolo(
                    take,
                    bars,
                    bpm,
                    chords.map((c) => c.label)
                  )
                }
              >
                <Download size={15} />
                导出独奏六线谱
              </button>
              <button
                className="text-link"
                onClick={() => {
                  stop()
                  setConfirm('delete')
                }}
              >
                <Trash2 size={15} />
                移除独奏
              </button>
            </div>
          </div>
          <div className="row spaced">
            <div className="row jam-bar-nav">
              <span className="muted">跳到小节</span>
              {Array.from({ length: bars }, (_, i) => (
                <button
                  key={i}
                  aria-label={'查看第 ' + (i + 1) + ' 小节'}
                  aria-current={bar === i}
                  className={take.some((n) => Math.floor(n.tick / 24) === i) ? 'filled' : ''}
                  onClick={() => {
                    stop()
                    setIndex(i)
                    setSoloFocus(i * 24)
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <span className="muted">每拍 6 格 · 点品号试听并查看指位</span>
          </div>
          <TabScore
            compact
            steps={steps.slice(bar * 24, (bar + 1) * 24)}
            barOffset={bar}
            active={currentTick < 0 ? -1 : currentTick % 24}
            division={6}
            bpm={bpm}
            chords={[chord.label]}
            onSelect={(i) => playGrid(bar * 24 + i)}
          />
        </section>
      )}
      {confirm && (
        <Modal
          title={confirm === 'delete' ? '移除这段独奏？' : '重新录制这段独奏？'}
          close={() => setConfirm(undefined)}
        >
          <p>
            {g.title} · {names[root]} · {bars} 小节 · {take.length} 音<br />
            {confirm === 'delete'
              ? '只有这段独奏会被移除。移除后可以撤销。'
              : '预备四拍后开始。弹下第一个音才会替换原独奏，录完可在「我的独奏」撤销重录。'}
          </p>
          <div className="row jam-confirm">
            <button className="outline" onClick={() => setConfirm(undefined)}>
              取消
            </button>
            <button
              className={confirm === 'delete' ? 'outline live' : 'primary'}
              onClick={() => {
                setConfirm(undefined)
                if (confirm === 'delete') {
                  reset()
                  setSolos({ ...solos, [slot]: { take: [], undo: take } })
                } else run('record')
              }}
            >
              {confirm === 'delete' ? '确认移除' : '开始预备'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// Lesson examples use A as their reference. Transpose the fingering and the cue together.
function lessonPlan(lesson: number, root: number, second: boolean) {
  const note = (offset: number) => spell(root, offset)
  const spot = (string: number, fret: number, beat: number, hint: string) => {
    // Keep both ends of each slide together, even when transposing across the nut.
    const shift = ((root + 9) % 12) - 6
    const s = shift === -6 && (string === 2 || string === 3) ? string : string - 1
    const shifted = fret + shift + strings[string - 1] - strings[s]
    const f = shifted < 0 ? shifted + 12 : shifted
    return { s, f, beat, hint, name: note((strings[s] + f - root) % 12) }
  }
  const tonic = names[root]
  const third = note(3)
  const fourth = note(5)
  const fifth = note(7)
  const sixth = note(8)
  switch (lesson) {
    case 14:
      return {
        prompt: `用 ${third}、${fourth}、${fifth} 换节奏。每句最后回到 ${tonic}。`,
        targets: [spot(4, 7, 4, `${tonic} 既是音阶的主音，也是 ${tonic}m 的根音。`)],
      }
    case 15:
      return {
        prompt: `前面三拍都弹 ${note(10)}、${fifth}、${fourth}，结尾轮流停在 ${third} 和 ${tonic}。`,
        targets: [
          spot(5, 3, 4, `落在 ${third} 和弦的根音上，听大调的结束感。`),
          spot(5, 0, 4, `这次回到 ${tonic}m 的根音，听小调的结束感。`),
        ],
      }
    case 20:
      return {
        prompt: `用 ${tonic}、${third} 开头，问句落 ${fourth}，答句落 ${tonic}。第四拍先不拨弦。`,
        targets: [
          spot(3, 7, 3, `${fourth} 在和弦外，留一点悬念，像在提问。`),
          spot(4, 7, 3, `${tonic} 是和弦根音，换这个结尾来回答。`),
        ],
      }
    case 21:
      return {
        prompt: second
          ? `${tonic}m 最后一拍弹 ${fifth}，换到 ${fourth}m 时上行一品弹 ${sixth}。`
          : `第一拍落准。先在 ${tonic}m 上弹 ${third}，换到 ${fourth}m 时弹 ${fourth}。`,
        rounds: [`${third} → ${fourth}`, `${fifth} → ${sixth}`],
        targets: second
          ? [
              spot(2, 5, 4, `${fifth} 是 ${tonic}m 的五音，换到 ${fourth}m 时升半音到 ${sixth}。`),
              spot(2, 6, 1, `${sixth} 不在小调五声音阶里，却是 ${fourth}m 的三音。`),
            ]
          : [
              spot(3, 5, 1, `${third} 是 ${tonic}m 的三音，换和弦时往右两品。`),
              spot(3, 7, 1, `${fourth} 是 ${fourth}m 的根音，在这里停两拍。`),
            ],
      }
    case 23:
      return {
        prompt: `每小节第一拍依次弹 ${third}、${fourth}、${fifth}、${tonic}。先练落点，再录独奏。`,
        targets: [
          spot(3, 5, 1, `第一句从 ${tonic}m 的三音开始。`),
          spot(3, 7, 1, `高两品，落到 ${fourth}m 的根音。`),
          spot(2, 5, 1, `换一根弦，落到 ${fifth}m 的根音。`),
          spot(4, 7, 1, `回到主音 ${tonic}，让它多响一会儿。`),
        ],
      }
  }
}

// Keep the suggested fingering close to the familiar fifth-position box.
function landing(midi: number) {
  const spots = strings.map((base, s) => ({ s, f: (midi - base + 36) % 12 }))
  return spots.reduce((best, p) => (Math.abs(p.f - 6) < Math.abs(best.f - 6) ? p : best), spots[3])
}

function exportSolo(take: Take, bars: number, bpm: number, chords: string[]) {
  const lines = ['FretLab · ' + bpm + ' BPM · 4/4 · 每拍 6 格 · 标准调弦', '']
  for (let bar = 0; bar < bars; bar++) {
    lines.push('第 ' + (bar + 1) + ' 小节 · ' + chords[bar % 4])
    lines.push('   ' + [1, 2, 3, 4].map((n) => String(n).padEnd(18)).join(''))
    for (const [s, name] of ['e', 'B', 'G', 'D', 'A', 'E'].entries()) {
      const cells = Array<string>(24).fill('---')
      for (const { tick, spot } of take) {
        if (Math.floor(tick / 24) === bar && s === spot.s) cells[tick % 24] = String(spot.f).padEnd(3, '-')
      }
      lines.push(name + ' |' + cells.join('') + '|')
    }
    lines.push('')
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }))
  link.download = 'FretLab-solo-' + bpm + 'bpm.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
