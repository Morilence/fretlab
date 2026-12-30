import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  Circle,
  Download,
  Drum,
  Guitar,
  Minus,
  Plus,
  Radio,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { audio } from './audio'
import { names, scales, spell, strings, strum, useSaved, useTransport } from './music'
import { PlayIcon, Select } from './ui'
import { Board, Legend, type Spot } from './Board'
import TabScore from './TabScore'
import './practice.css'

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
    tip: '用 C、D、E 试三种节奏，每次结尾都回到 4 弦 7 品的 A。',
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
    tip: '同一句旋律，先在 C 和弦上落到 C，再在 Am 和弦上落到 A。',
  },
  20: { ...grooves[0], title: '本课伴奏', bpm: 78, pattern: Array(4).fill([0, 9]) },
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
    tip: '先在 Am 上弹 C，再在 Dm 上弹 D。第二轮试试把 D 换成 2 弦 6 品的 F。',
  },
}
type Take = { tick: number; spot: Spot }[]
type Solos = Record<string, { take: Take; undo?: Take }>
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
  const track = custom && preset === 0 ? 'lesson' + lesson : preset
  const [root, setRoot] = useSaved('jamRoot', g.root, standalone)
  const [bpm, setBpm] = useSaved('jamBpm', g.bpm, standalone)
  const [mix, setMix] = useSaved('mix', [true, true, true], standalone)
  const layers = useRef(mix)
  const tempo = useRef(bpm)
  const [index, setIndex] = useState(-1)
  const [soloFocus, setSoloFocus] = useState(-1)
  const [lead, setLead] = useState(0)
  const [bars, setBars] = useSaved('jamBars', lesson === 23 ? 8 : 4, standalone)
  const [solos, setSolos] = useSaved<Solos>('solos', {})
  const slot = `${track}-${root}-${bars}`
  const { take, undo } = solos[slot] ?? { take: [] }
  const [dub, dubbing] = useState(true)
  const takeRef = useRef<Take>([])
  const fresh = useRef(true)
  const hear = useRef(true)
  const downbeat = useRef(0)
  const lab = useRef<HTMLElement>(null)
  const t = useTransport()
  const ticks = bars * 24
  const record = t.playing && lead > 0 && t.step < ticks + lead
  const currentTick = t.playing ? (t.step - lead) % ticks : soloFocus
  const steps = useMemo(() => {
    if (record || !take.length) return []
    const score = Array.from({ length: ticks }, (): number[][] => [])
    for (const { tick, spot } of take) score[tick].push([spot.s + 1, spot.f])
    return score
  }, [record, take, ticks])
  const atBeat = Math.floor(currentTick / 6)
  const bar = Math.max(0, Math.floor(atBeat / 4)) % 4
  const active = t.playing ? bar : Math.max(0, index)
  const chords = g.pattern.map(([offset, kind]) => {
    const key = (root + offset) % 12
    const low = key >= 4 ? key + 24 : key + 36
    const tonic = spell(root, offset)
    const label = tonic + (kind === 9 ? 'm' : kind === 10 ? '7' : '')
    const notes = scales[kind].steps.map((s) => low + 12 + s)
    return { low, label, notes, tones: scales[kind].steps.map((i) => spell(key, i, tonic)) }
  })
  function run(capture = false) {
    setSoloFocus(-1)
    setIndex(-1)
    takeRef.current = take
    tempo.current = bpm
    if (capture) {
      // Bring the playable strings into view before the count-in ends.
      requestAnimationFrame(() => {
        const panel = lab.current
        if (panel && panel.getBoundingClientRect().bottom > window.innerHeight) {
          panel.scrollIntoView({ block: panel.offsetHeight > window.innerHeight ? 'start' : 'center' })
        }
      })
      fresh.current = true
      hear.current = true
      dubbing(true)
    }
    const countIn = capture ? 24 : 0
    setLead(countIn)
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
          if (preset === 3 && part === 0) audio.note(c.notes[b] ?? c.notes[1], at, beat * 1.6, 0.52)
          else if (custom && preset === 0) {
            if (part === 0) strum(c.notes, at, beat * 0.9, 0.36, 0.016)
          } else if (
            preset !== 3 &&
            (within === 0 || within === 12 || within === 6 + half || within === 18 + half)
          )
            strum(
              within % 6 ? c.notes.slice(1).reverse() : c.notes,
              at,
              beat * (within % 6 ? 0.3 : 0.82),
              within % 6 ? 0.28 : 0.41,
              0.015
            )
        }
        if ((!capture || elapsed >= ticks) && hear.current)
          for (const { spot, tick: time } of takeRef.current) {
            if (time === tick) audio.note(strings[spot.s] + spot.f, at, beat * 1.3, 0.95, spot.s + 1)
          }
      },
      true
    )
  }
  function reset() {
    t.stop()
    setSoloFocus(-1)
    setIndex(-1)
    hear.current = true
    dubbing(true)
  }
  function changeTempo(next: number) {
    tempo.current = next
    setBpm(next)
  }
  function captureNote(spot: Spot) {
    setSoloFocus(-1)
    if (!record || currentTick < 0) return
    const tick = Math.max(0, Math.min(ticks - 1, Math.round(((audio.now() - downbeat.current) * bpm) / 10)))
    // Keep the last solo until the player actually plays a replacement note.
    const played = fresh.current ? [] : takeRef.current
    const data = [...played.filter((n) => n.tick !== tick || n.spot.s !== spot.s), { tick, spot }]
    const previous = fresh.current && take.length ? take : undo
    fresh.current = false
    takeRef.current = data
    setSolos({ ...solos, [slot]: { take: data, undo: previous } })
  }
  return (
    <div className="jam">
      <div className="page-heading">
        <h1>即兴伴奏</h1>
        <p>选个律动，拿起琴跟着弹。手边没有吉他，就用下方指板录一轮独奏。</p>
      </div>
      <section className="panel mixer">
        <div className="row spaced jam-settings">
          <div className="seg">
            {styles.map((style, i) => (
              <button
                key={i}
                className={preset === i ? 'on' : ''}
                disabled={record}
                onClick={() => {
                  if (i === preset) return
                  reset()
                  choose(i)
                  setRoot(style.root)
                  setBpm(style.bpm)
                }}
              >
                {style.title}
              </button>
            ))}
          </div>
          <div className="row">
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
        </div>
        <div className="chords">
          {chords.map((c, i) => (
            <button
              key={i}
              className={active === i && (atBeat >= 0 || !t.playing) ? 'playing-chord' : ''}
              disabled={record}
              onClick={() => {
                t.stop()
                setSoloFocus(-1)
                setIndex(i)
                strum(c.notes)
              }}
            >
              <span>0{i + (atBeat >= 16 ? 5 : 1)}</span>
              <strong>{c.label}</strong>
              <small>{c.tones.join(' · ')}</small>
              <div className="beat-pips">
                {[0, 1, 2, 3].map((b) => (
                  <i key={b} className={t.playing && atBeat % 16 === i * 4 + b ? 'on' : ''} />
                ))}
              </div>
            </button>
          ))}
        </div>
        <div className="row spaced mix-buttons">
          <button className="primary" onClick={() => (t.playing ? t.stop() : run())}>
            <PlayIcon active={t.playing} />
            {t.playing ? '停止伴奏' : '播放伴奏'}
          </button>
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
        </div>
      </section>
      <section ref={lab} className="panel lab jam-lab">
        <div className="row spaced jam-settings">
          <h2 className="row">
            <Radio size={22} color="var(--lime)" />
            {names[root]} {scales[g.scale].name}
            {t.playing && (
              <span className="jam-follow">
                <b>{atBeat < 0 ? '预备' : chords[bar].label}</b>
                <span>{atBeat < 0 ? -atBeat : Math.floor(atBeat / 4) + 1 + '/' + bars}</span>
                <span className="beat-pips">
                  {[0, 1, 2, 3].map((i) => (
                    <i key={i} className={(atBeat + 4) % 4 === i ? 'on' : ''} />
                  ))}
                </span>
              </span>
            )}
          </h2>
          <div className="row recorder">
            {!record && (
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
            )}
            {take.length > 0 && !record && (
              <>
                <button
                  className="text-link"
                  onClick={() => {
                    setSoloFocus(-1)
                    hear.current = !dub
                    dubbing(!dub)
                  }}
                >
                  {dub ? <Volume2 size={16} /> : <VolumeX size={16} />} 独奏 · {take.length} 音
                </button>
                <button
                  className="icon"
                  aria-label="导出独奏六线谱"
                  title="导出独奏六线谱"
                  onClick={() =>
                    exportSolo(
                      take,
                      bars,
                      bpm,
                      chords.map((c) => c.label)
                    )
                  }
                >
                  <Download size={17} />
                </button>
                <button
                  className="icon"
                  aria-label="移除独奏"
                  title="移除独奏"
                  onClick={() => {
                    reset()
                    setSolos({ ...solos, [slot]: { take: [], undo: take } })
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </>
            )}
            {!record && undo?.length ? (
              <button
                className="text-link"
                aria-label={take.length ? '撤销重录' : '撤销移除'}
                title={take.length ? '撤销重录' : '撤销移除'}
                onClick={() => {
                  reset()
                  setSolos({ ...solos, [slot]: { take: undo } })
                }}
              >
                <Undo2 size={16} />
                {!take.length && '撤销移除'}
              </button>
            ) : null}
            <button
              className={'outline' + (record ? ' live' : '')}
              onClick={() => (record ? t.stop() : run(true))}
            >
              <Circle color="#ff805f" fill="#ff805f" size={12} />
              {record
                ? atBeat < 0
                  ? '预备 ' + -atBeat + ' · 取消'
                  : '停止录制'
                : take.length
                  ? '重新录制'
                  : '录一轮'}
            </button>
          </div>
        </div>
        <Board
          root={root}
          mode={g.scale}
          onPick={captureNote}
          follow
          active={t.playing && !dub ? [] : steps[currentTick]?.map(([s, f]) => ({ s: s - 1, f }))}
        />
        <div className="row spaced board-bottom">
          <Legend root={root} />
          <p className="muted">
            {record
              ? atBeat < 0
                ? '预备 4 拍后开始，点取消可保留上次独奏。'
                : '第 ' + (Math.floor(atBeat / 4) + 1) + ' / ' + bars + ' 小节，录满后自动循环回放。'
              : take.length
                ? '独奏按律动、调性和小节数在本机保存，可下载六线谱。'
                : undo?.length
                  ? '已移除这段独奏，可点「撤销移除」找回。'
                  : '录制指板点击，预备 4 拍后开始。也可以点击上方和弦单独试听。'}
          </p>
        </div>
      </section>
      {steps.length > 0 && (
        <section className="panel jam-score">
          <div className="row spaced">
            <h2>我的独奏</h2>
            <span className="muted">每拍 6 格 · 点谱面试听并查看指位</span>
          </div>
          <TabScore
            compact
            steps={steps}
            active={currentTick}
            division={6}
            bpm={bpm}
            chords={Array.from({ length: bars }, (_, i) => chords[i % 4].label)}
            onSelect={(i) => {
              t.stop()
              setSoloFocus(i)
              setIndex(Math.floor(i / 24) % 4)
              const at = audio.now() + 0.035
              for (const [s, f] of steps[i]) audio.note(strings[s - 1] + f, at, (60 / bpm) * 1.3, 0.95, s)
            }}
          />
        </section>
      )}
      <div className="jam-guide">
        <p>
          <b>这一轮试试</b>
          {preset === 0 && root !== 9
            ? '先在高音弦上挑三个亮起的音，每两小节弹一句，最后落到绿色根音。'
            : g.tip}
        </p>
        <a href={'#/courses/' + (lesson ?? 20)} className="text-link">
          {lesson === undefined ? '跟课练习' : '返回本课'}
          <ArrowRight size={16} />
        </a>
      </div>
    </div>
  )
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
