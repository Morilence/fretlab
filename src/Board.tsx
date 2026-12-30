import { lazy, Suspense, type CSSProperties, useContext, useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  Check,
  CircleHelp,
  Crosshair,
  Lightbulb,
  Maximize2,
  Minimize2,
  RotateCcw,
  Timer,
  Trophy,
  Volume2,
} from 'lucide-react'
import { audio } from './audio'
import { chapters } from './lessons'
import {
  degrees,
  GuitarContext,
  hz,
  names,
  pitch,
  read,
  scales,
  spell,
  strings,
  strum,
  touchPractice,
  useSaved,
  useTransport,
} from './music'
import { fretLabel, Modal, PlayIcon, Select } from './ui'
import { NoteLens, Term } from './Theory'
import './board.css'

const Guitar3D = lazy(() => import('./Guitar3D'))

export type Spot = { s: number; f: number }
type BoardProps = {
  root: number
  tonic?: string
  mode: number
  numbered?: boolean
  frets?: number
  active?: Spot[]
  target?: Spot
  onPick?: (p: Spot) => void
  hidden?: boolean
  targetString?: number
  follow?: boolean
  playing?: boolean
  overview?: boolean
  positions?: Spot[]
  voicing?: number[]
  onNeck?: () => void
  attack?: number
  flat?: boolean
  onUnavailable?: () => void
}

export function Board(props: BoardProps) {
  const { root, mode, active = [], numbered, hidden, positions, overview = false, playing } = props
  const guitar = useContext(GuitarContext)
  const [unavailable, fallback] = useState(false)
  if (hidden || unavailable || props.flat) return <FlatBoard {...props} />
  const frets = Math.max(guitar === 'acoustic' ? 20 : 22, props.frets ?? 0, ...active.map((p) => p.f))
  const markers = strings.flatMap((base, s) =>
    Array.from({ length: frets + 1 }, (_, f) => {
      const interval = (base + f - root) % 12
      const note = names[(base + f) % 12]
      const included = scales[mode].steps.includes(interval)
      if (positions ? !positions.some((p) => p.s === s && p.f === f) : !included) return null
      return {
        s,
        f,
        label: numbered ? degrees[interval] : included && mode !== 13 ? spell(root, interval, props.tonic) : note,
        root: interval === 0 && !(positions && mode === 13),
      }
    }).filter((m) => m !== null)
  )
  return (
    <div className="guitar-viewport">
      <Suspense fallback={<div className="instrument-loading">{props.voicing ? '正在加载吉他…' : '正在加载指板…'}</div>}>
        <Guitar3D
          {...{ guitar, frets, overview, markers, active, playing }}
          voicing={props.voicing}
          onNeck={props.onNeck}
          attack={props.attack}
          target={props.target}
          onPick={(spot) => {
            touchPractice()
            props.onPick?.(spot)
            audio.pluck(strings[spot.s] + spot.f, spot.s + 1)
          }}
          onUnavailable={() => {
            fallback(true)
            props.onUnavailable?.()
          }}
        />
      </Suspense>
    </div>
  )
}

function FlatBoard({
  root,
  tonic,
  mode,
  numbered,
  frets = 12,
  active,
  target,
  onPick,
  hidden,
  targetString,
  follow = false,
  positions,
}: BoardProps) {
  const [hit, setHit] = useState<Spot>()
  const [cursor, moveCursor] = useState<Spot>(target ?? { s: 0, f: 0 })
  const timer = useRef(0)
  const pointer = useRef('')
  const scrollBox = useRef<HTMLDivElement>(null)
  const tracking = follow && active?.length ? active : follow && target ? [target] : []
  const high = Math.max(0, ...tracking.map((p) => p.f))
  const low = Math.min(...tracking.map((p) => p.f).filter(Boolean))
  useEffect(() => {
    const box = scrollBox.current
    if (!high || !box || box.clientWidth >= box.scrollWidth) return
    const nut = box.querySelector('.cell')!.getBoundingClientRect().width
    const width = (box.scrollWidth - nut) / frets
    const left = (low - 1) * width
    const right = high * width + nut
    if (left < box.scrollLeft || right > box.scrollLeft + box.clientWidth)
      box.scrollLeft = (left + right - box.clientWidth) / 2
  }, [low, high, frets])
  useEffect(() => () => clearTimeout(timer.current), [])
  const ticks = Array.from({ length: frets + 1 }, (_, i) => i)
  const play = (s: number, f: number) => {
    touchPractice()
    onPick?.({ s, f })
    audio.pluck(strings[s] + f, s + 1)
    setHit({ s, f })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setHit(undefined), 580)
  }
  return (
    <div className="board-scroll" ref={scrollBox}>
      <div
        className="board"
        role="group"
        aria-label="吉他指板。方向键换弦品，回车或空格拨弦"
        style={{ '--frets': frets, '--min': Math.max(380, frets * 50 + 60) + 'px' } as CSSProperties}
      >
        <div className="neck">
          <div className="wires">
            {ticks.map((f) => (
              <div key={f}>
                {[3, 5, 7, 9, 12, 15, 17].includes(f) && <i className={f === 12 ? 'double' : ''} />}
              </div>
            ))}
          </div>
          {strings.map((base, s) => (
            <div className={'string str' + s + (s === targetString ? ' target' : '')} key={s}>
              {ticks.map((f) => {
                const midi = base + f
                const diff = (midi - root + 12) % 12
                const lit =
                  !hidden &&
                  (positions
                    ? positions.some((p) => p.s === s && p.f === f)
                    : scales[mode].steps.includes(diff))
                const selected = active?.length
                  ? active.some((p) => p.s === s && p.f === f)
                  : hit?.s === s && hit.f === f
                const note =
                  lit && mode !== 13 && scales[mode].steps.includes(diff)
                    ? spell(root, diff, tonic)
                    : names[midi % 12]
                const text = numbered ? degrees[diff] : note
                return (
                  <button
                    key={f}
                    type="button"
                    data-spot={f * 6 + s}
                    tabIndex={cursor.s === s && Math.min(cursor.f, frets) === f ? 0 : -1}
                    onFocus={() => moveCursor({ s, f })}
                    onKeyDown={(e) => {
                      let next = f * 6 + s
                      if (e.key === 'ArrowRight') next += 6
                      else if (e.key === 'ArrowLeft') next -= 6
                      else if (e.key === 'ArrowUp') next -= Number(s > 0)
                      else if (e.key === 'ArrowDown') next += Number(s < 5)
                      else if (e.key === 'Home') next = s
                      else if (e.key === 'End') next = frets * 6 + s
                      else return
                      e.preventDefault()
                      scrollBox.current?.querySelector<HTMLButtonElement>('[data-spot="' + next + '"]')?.focus()
                    }}
                    data-target={target?.s === s && target.f === f ? '' : undefined}
                    className={
                      'cell' +
                      (lit ? ' lit' : '') +
                      (lit && diff === 0 && !(positions && mode === 13) ? ' root-note' : '') +
                      (selected ? ' hit' : '')
                    }
                    aria-label={`${s + 1} 弦 ${f} 品${hidden ? '' : ' ' + note}`}
                    onPointerDown={(e) => {
                      pointer.current = e.pointerType
                      if (e.button === 0 && e.pointerType !== 'touch') play(s, f)
                    }}
                    onClick={(e) => {
                      if (e.detail === 0 || pointer.current === 'touch') play(s, f)
                    }}
                  >
                    {f === 0 && <small>{s + 1}</small>}
                    <b>{fretLabel(hidden ? (selected || f === 0 ? names[midi % 12] : '') : text)}</b>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <div className="fret-label">
          {ticks.map((f) => (
            <span className={[3, 5, 7, 9, 12, 15, 17].includes(f) ? 'dot-num' : ''} key={f}>
              {f}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

export function BoardIcon() {
  return (
    <svg
      viewBox="0 0 26 26"
      fill="none"
      width="25"
      height="25"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <rect x="2" y="5" width="22" height="16" rx="3" />
      <path d="M2 10.3h22M2 15.7h22M9 5v16m8-16v16" />
      <circle cx="13" cy="13" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function Legend({ root }: { root: number }) {
  return (
    <div className="legend">
      <span>
        <i />
        根音 {names[root]}
      </span>
      <span>
        <i />
        其他构成音
      </span>
    </div>
  )
}

// The first pass uses the exact strings and frets printed on the lesson TAB.
const course = chapters.flatMap((chapter) => chapter.lessons)
function phrase(lesson: number, start = 0, end?: number) {
  return course[lesson].demo.steps.slice(start, end).flatMap((step) =>
    step.map(([s, f]) => ({ s: s - 1, f }))
  )
}

type Drill = { title: string; spots: Spot[]; root?: number }
const drills: Record<number, Drill[]> = {
  0: [
    { title: '从最粗的弦开始，边弹边念 E、A、D、G、B、E', spots: phrase(0) },
    { title: '沿刚才的高音 E 向右走三品，听听 G', spots: [{ s: 0, f: 3 }] },
  ],
  1: [
    { title: '在 1 弦上从 E 走到 A，每次升半音', spots: phrase(1) },
    { title: '换到 2 弦。B 到 C 走一品，C 到 D 走两品', spots: [0, 1, 3].map((f) => ({ s: 1, f })) },
  ],
  2: [
    { title: '换一根弦弹同一个 E，比较两次的频率', spots: phrase(2, 8) },
    { title: '再找两个一样高的 B。这次只差四品', spots: phrase(2, 6, 8) },
  ],
  3: [
    { title: '跨两根弦找高八度的 G，看看频率怎么变', spots: phrase(3, 0, 3) },
    { title: '从 C 出发再试一次。经过 B 弦时要多走一品', spots: [{ s: 4, f: 3 }, { s: 2, f: 5 }, { s: 0, f: 8 }] },
  ],
  7: [
    { title: '分开拨响 G 和 D，听听 G5 的根音与五度', spots: phrase(7, 0, 2) },
    { title: '两个手指一起右移两品，弹出 A5', spots: phrase(7, 3, 5) },
    { title: '移到 5 弦和 4 弦，同样的形状变成 C5', spots: [{ s: 4, f: 3 }, { s: 3, f: 5 }] },
  ],
  12: [
    { title: '在 5 弦上弹 C 大调。留意 E 到 F、B 到 C', spots: phrase(12), root: 0 },
    { title: '换到 3 弦弹 G 大调，仍然是全全半、全全全半', spots: [...scales[2].steps, 12].map((f) => ({ s: 2, f })), root: 7 },
  ],
  13: [
    { title: 'C 大调 · 唱着 3、1、2、5 弹一遍', spots: phrase(13, 0, 4), root: 0 },
    { title: 'G 大调 · 换主音，仍然唱 3、1、2、5', spots: phrase(13, 4), root: 7 },
    { title: 'D 大调 · 在 4 弦上弹出相同的级数', spots: [4, 0, 2, 7].map((f) => ({ s: 3, f })), root: 2 },
  ],
}

const takeaways: Record<number, string> = {
  0: '从高音 E 走三品就到了 G。谱上的 0 代表空弦。',
  1: '一品是半音，两品是全音。试着去别的弦上数一数。',
  2: '两处的音高相同。换弦能让手指少跑几品。',
  3: '每升一个八度，音名相同，频率翻倍。',
  7: '两个手指一起移动，根音上方的五度不变。',
  12: '从 C 或 G 出发，大调的半音都在 3 到 4、7 到高音 1 之间。',
  13: '换了三个调，旋律还是 3、1、2、5。',
}

export default function Lab({ lesson, challengeOpen = false }: { lesson?: number; challengeOpen?: boolean }) {
  const [expanded, expand] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) expand(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [expanded])
  const zoom = (
    <button
      className="icon zoom"
      aria-label={expanded ? '收起指板' : '放大指板'}
      onClick={() => expand(!expanded)}
    >
      {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
    </button>
  )
  return (
    <section className={'panel lab' + (expanded ? ' expanded' : '')}>
      <div className="lab-main">
        {challengeOpen ? <Hunt zoom={zoom} /> : <Explore lesson={lesson} zoom={zoom} />}
      </div>
    </section>
  )
}

function Explore({ lesson, zoom }: { lesson?: number; zoom: React.ReactNode }) {
  const standalone = lesson === undefined
  const groups = standalone ? undefined : drills[lesson]
  const [exploring, explore] = useState(false)
  const [round, changeRound] = useState(0)
  const [step, advance] = useState(0)
  const [wrong, retry] = useState(false)
  const task = exploring ? undefined : groups?.[round]
  const target = task?.spots[step]
  const done = task && !target
  const frets = lesson === 3 ? 17 : lesson === 12 ? 15 : 12
  // Experimenting with a different key must not transpose the score reader.
  const [key, setRoot] = useSaved('lab.root', standalone ? read('root', 9) : lesson === 3 || lesson === 7 ? 7 : 0, standalone)
  const [scale, setMode] = useSaved('lab.mode', standalone ? read('mode', 0) : lesson >= 12 ? 2 : 13, standalone)
  const [showDegrees, setNumbered] = useSaved('lab.numbered', standalone ? read('numbered', false) : lesson === 13, standalone)
  const root = task ? task.root ?? 0 : key
  const mode = task ? (task.root === undefined ? 13 : 2) : scale
  const numbered = task ? lesson === 13 : showDegrees
  const [note, setNote] = useState<Spot>()
  const [help, showHelp] = useState(false)
  const t = useTransport()
  const chord = mode >= 8 && mode < 13
  const first = root >= 4 ? root + 36 : root + 48
  const steps = scales[mode].steps
  const bass = first >= strings[4] ? 4 : 5
  const intervals = chord ? [0, 7, steps[3] ?? 12, steps[1] + 12] : [...steps, 12]
  const spots = task?.spots ?? intervals.map((interval, i) => {
    const s = chord ? bass - i : strings.findIndex((v) => first + interval >= v)
    return { s, f: first + interval - strings[s] }
  })
  const together = t.playing && (chord || (task && lesson === 7 && t.pos === spots.length))
  const current = t.playing ? spots[together ? 0 : t.pos] : note
  const midi = current ? strings[current.s] + current.f : 0
  const distance = (midi - root + 12) % 12
  const sameNote = !task && current &&
    strings
      .flatMap((base, s) => {
        const f = midi - base
        return s !== current.s && f >= 0 && f <= frets ? [{ s, f }] : []
      })
      .sort((a, b) => Math.abs(a.f - current.f) - Math.abs(b.f - current.f))[0]
  const named = mode !== 13 && steps.includes(distance) ? spell(root, distance) : names[midi % 12]
  function reset() {
    t.stop()
    setNote(undefined)
    retry(false)
  }
  function listen() {
    if (t.playing) return reset()
    setNote(undefined)
    retry(false)
    const notes = spots.map(({ s, f }) => strings[s] + f)
    if (chord) return t.start(1, 1.8, (_, at) => strum(notes, at))
    const beat = task && lesson !== undefined ? 60 / course[lesson].demo.bpm : 0.52
    t.start(notes.length + Number(!!task && lesson === 7), beat, (i, at) => {
      if (i === notes.length) strum(notes, at, beat, 0.7, 0)
      else audio.note(notes[i], at, beat, 0.86, spots[i].s + 1)
    })
  }
  function pick(p: Spot) {
    if (t.playing) t.stop()
    setNote(p)
    if (!target || !task) return
    const matched = p.s === target.s && p.f === target.f
    retry(!matched)
    if (!matched) return
    if (step + 1 === task.spots.length && groups?.[round + 1]) {
      changeRound(round + 1)
      advance(0)
    } else advance(step + 1)
  }
  return (
    <div className="lab-explore" data-guided={task ? '' : undefined}>
      <div className="board-bar row">
        {task && groups ? (
          <div className="row board-prompt">
            <span>{done ? <Check size={15} /> : `第 ${round + 1} / ${groups.length} 组`}</span>
            <h2>{done && lesson !== undefined ? takeaways[lesson] : task.title}</h2>
          </div>
        ) : (
          <div className="row board-settings">
            <Select
              label="根音"
              value={root}
              options={names}
              onChange={(v) => {
                reset()
                setRoot(v)
              }}
            />
            <Select
              label="音阶或和弦"
              value={mode}
              options={scales.map((s) => s.name)}
              onChange={(v) => {
                reset()
                setMode(v)
              }}
            />
            <div className="seg">
              {['音名', '级数'].map((text, i) => (
                <button
                  key={i}
                  aria-pressed={Number(numbered) === i}
                  className={Number(numbered) === i ? 'on' : ''}
                  onClick={() => setNumbered(i === 1)}
                >
                  {text}
                </button>
              ))}
            </div>
            <button className="icon help" aria-label="指板使用说明" onClick={() => showHelp(true)}>
              <CircleHelp size={17} />
            </button>
          </div>
        )}
        {groups && (
          <button className="outline" onClick={() => {
            reset()
            explore(!exploring)
          }}>
            {exploring ? '回到本课练习' : '自由探索'}
          </button>
        )}
        {zoom}
      </div>
      <Board
        follow
        playing={t.playing}
        frets={frets}
        root={root}
        mode={mode}
        numbered={numbered}
        positions={task?.spots}
        target={t.playing ? undefined : target}
        active={together ? spots : current && (t.playing || !task || done) ? [current] : []}
        onPick={pick}
      />
      <div className="row board-bottom">
        {task ? (
          <div className="row board-progress" role="status">
            {t.playing ? (
              <span>示范中 · {together ? '一起拨响' : `${t.pos + 1} / ${spots.length}`}</span>
            ) : target ? (
              <>
                <div className="row board-count" aria-label={`已弹 ${step} / ${spots.length} 个音`}>
                  {spots.map((_, i) => <i key={i} data-passed={i < step || undefined} data-now={i === step || undefined} />)}
                </div>
                <span>下一音 <b>{target.s + 1} 弦 {target.f ? target.f + ' 品' : '空弦'} · {names[(strings[target.s] + target.f) % 12]}</b></span>
              </>
            ) : (
              <button className="text-link" onClick={() => {
                reset()
                changeRound(0)
                advance(0)
              }}>
                <RotateCcw size={15} />再练一遍
              </button>
            )}
          </div>
        ) : <Legend root={root} />}
        <div className="readout">
          {current ? (
            <>
              <strong>{pitch(midi, named)}</strong> {current.s + 1} 弦 {current.f ? current.f + ' 品' : '空弦'}
              {wrong && target ? (
                <span className="board-correction">
                  {target.s !== current.s
                    ? (strings[target.s] + target.f === midi ? '音高对了，试试换弦' : `换到 ${target.s + 1} 弦`)
                    : `往${current.f < target.f ? '右' : '左'}走 ${Math.abs(current.f - target.f)} 品`}
                </span>
              ) : <span>· {hz(midi).toFixed(1)} Hz</span>}
            </>
          ) : done ? '本课指板练习已完成' : task ? '按亮圈的顺序拨弦' : '点弦试听，拖动空白处换把位'}
        </div>
        {done && !t.playing ? (
          <>
            <a className="text-link" href={'#/courses/' + lesson + '?practice=1'}>练习清单</a>
            <a className="primary" href={'#/courses/' + lesson + '?quiz=1'}>课后小测 <ArrowRight size={15} /></a>
          </>
        ) : (
          <button className="outline play-scale" onClick={listen}>
            <PlayIcon active={t.playing} size={13} />
            {t.playing ? '停止播放' : task ? '听这一组' : chord ? '播放和弦' : '播放音阶'}
          </button>
        )}
      </div>
      {!task && (
        <>
          <div className="theory-strip">
            {steps.map((step) => (
              <button
                aria-pressed={!!current && distance === step}
                key={step}
                onClick={() => {
                  if (t.playing) t.stop()
                  const s = strings.findIndex((base) => first + step >= base)
                  setNote({ s, f: first + step - strings[s] })
                  audio.note(first + step, undefined, 2, 0.86, s + 1)
                }}
              >
                <strong>{mode === 13 ? names[(root + step) % 12] : spell(root, step)}</strong>
                {degrees[step]}
              </button>
            ))}
          </div>
          <div className="lab-compare">
            <NoteLens root={root} mode={mode} midi={note && strings[note.s] + note.f} onOpen={t.stop} />
            {sameNote && note && !t.playing && (
              <button className="text-link" onClick={() => {
                t.stop()
                audio.note(midi, undefined, 1.3, 0.86, sameNote.s + 1)
                setNote(sameNote)
              }}>
                <Volume2 size={16} />在 {sameNote.s + 1} 弦 {sameNote.f} 品听同一个音
              </button>
            )}
            {chord && (
              <a
                className="text-link"
                href={
                  '#/tools/chords?root=' + root + '&type=' + (mode - 8) +
                  (lesson !== undefined ? '&lesson=' + lesson : '')
                }
              >
                查看 {names[root]} {scales[mode].name}指法 <ArrowRight size={15} />
              </a>
            )}
            {numbered && <Term topic="degree" label="怎么读级数" root={root} onOpen={t.stop} />}
          </div>
        </>
      )}
      {help && (
        <Modal title="像读六线谱一样读指板" close={() => showHelp(false)}>
          <p>最上面是最细的 1 弦，最下面是最粗的 6 弦。左边的空弦记作 0，往右每走一品，音高升一个半音。</p>
          <p>点任意位置试听。用键盘时，按方向键换弦换品，回车或空格拨弦。按 Tab 离开指板。</p>
          <p>绿色是根音，紫色是其他构成音。切换「级数」看每个音离根音多远。比如在 A 小调五声音阶里，C 是 ♭3，比 A 高三个半音。</p>
          {standalone && <a className="primary" href="#/courses/0">从第一课开始</a>}
        </Modal>
      )}
    </div>
  )
}

function newTarget(frets: number, prev?: Spot) {
  const possible: Spot[] = []
  strings.forEach((base, s) => {
    for (let f = 1; f <= frets; f++) {
      if (s === prev?.s && f === prev.f) continue
      if (frets > 5 || names[(base + f) % 12].length === 1) possible.push({ s, f })
    }
  })
  return possible[Math.floor(Math.random() * possible.length)]
}

function Hunt({ zoom }: { zoom: React.ReactNode }) {
  const [frets, range] = useState(5)
  const [best, record] = useSaved('hunt', [0, 0])
  const [target, setTarget] = useState<Spot>()
  const [remaining, time] = useState(60)
  const [points, score] = useState(0)
  const [combo, chain] = useState(0)
  const [hint, reveal] = useState(false)
  const [message, say] = useState('')
  const limit = useRef(0)
  const running = Boolean(target)
  const level = frets === 5 ? 0 : 1
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((limit.current - performance.now()) / 1000))
      time(left)
      if (!left) setTarget(undefined)
    }, 150)
    return () => clearInterval(timer)
  }, [running])
  function start(e: React.MouseEvent<HTMLButtonElement>) {
    touchPractice()
    if (!e.detail) e.currentTarget.closest('.hunt')?.querySelector<HTMLButtonElement>('.cell[tabindex="0"]')?.focus()
    limit.current = performance.now() + 60000
    setTarget(newTarget(frets))
    time(60)
    score(0)
    chain(0)
    reveal(false)
    say('')
  }
  function check({ s, f }: Spot) {
    if (!target) return
    if (target.s === s && target.f === f) {
      const earned = hint ? 1 : 10 + Math.min(combo, 5) * 2
      say(
        '找到了！' + (s + 1) + ' 弦 ' + f + ' 品是 ' + names[(strings[s] + f) % 12] + '，+' + earned + ' 分'
      )
      score(points + earned)
      if (points + earned > best[level]) record(best.map((v, i) => (i === level ? points + earned : v)))
      chain(hint ? 0 : combo + 1)
      reveal(false)
      setTarget(newTarget(frets, target))
    } else {
      chain(0)
      const distance = target.f - f
      const actual = strings[s] + f
      say(
        s !== target.s
          ? (actual === strings[target.s] + target.f ? '音高正确，换到指定的' : '先找亮起的') +
              '第 ' +
              (target.s + 1) +
              ' 弦。'
          : '这是 ' +
              pitch(actual) +
              '，比目标' +
              (distance > 0 ? '低' : '高') +
              ' ' +
              Math.abs(distance) +
              ' 个半音。往' +
              (distance > 0 ? '右' : '左') +
              '移同样多的品数。'
      )
    }
  }
  return (
    <div className="hunt">
      <div className="row board-bar">
        <h2 aria-live="polite">
          {target ? (
            <>在 {target.s + 1} 弦找到 <strong>{names[(strings[target.s] + target.f) % 12]}</strong></>
          ) : remaining === 0 ? '本轮得分 · ' + points : '60 秒内，你能找对几个音？'}
        </h2>
        {target ? (
          <>
            <span className="row hunt-clock"><Timer size={16} />{remaining}s</span>
            <button className="outline" onClick={() => {
              touchPractice()
              audio.note(strings[target.s] + target.f, undefined, 1.2, 0.86, target.s + 1)
            }}>
              <Volume2 size={15} />听目标音
            </button>
            <button className="text-link" onClick={() => {
              time(0)
              setTarget(undefined)
              reveal(false)
            }}>结束本轮</button>
          </>
        ) : (
          <>
            <div className="seg">
              <button className={!level ? 'on' : ''} aria-pressed={!level} onClick={() => range(5)}>
                前 5 品
              </button>
              <button className={level ? 'on' : ''} aria-pressed={!!level} onClick={() => range(12)}>
                前 12 品
              </button>
            </div>
            <button className="primary" onClick={start}>
              <Crosshair size={16} />{remaining === 0 ? '再来一局' : '开始挑战'}
            </button>
          </>
        )}
        {zoom}
      </div>
      <Board
        root={0}
        mode={0}
        hidden
        follow
        frets={frets}
        targetString={target?.s}
        onPick={check}
        active={hint && target ? [target] : []}
      />
      <div className="row spaced hunt-row">
        {target ? (
          <>
            <span className="muted" role="status">{message || '从空弦开始数，每品升高半音。'}</span>
            <div className="row hunt-score">
              <b>{points} 分</b> 连对 {combo} 次
              <button
                className="outline"
                disabled={hint}
                onClick={() => {
                  reveal(true)
                  audio.note(strings[target.s] + target.f, undefined, 1.2, 0.86, target.s + 1)
                  say(
                    '从空弦 ' + names[strings[target.s] % 12] + ' 向右走 ' + target.f +
                    ' 品到 ' + names[(strings[target.s] + target.f) % 12] + '。'
                  )
                }}
              >
                <Lightbulb size={15} />提示
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="muted">{level ? '包含升降音' : '只找自然音'}，连对有加分，使用提示后答对得 1 分。</span>
            <span className="muted"><Trophy size={16} />最佳 {best[level]} 分</span>
          </>
        )}
      </div>
    </div>
  )
}
