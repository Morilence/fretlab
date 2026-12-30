import { lazy, Suspense, type CSSProperties, useContext, useEffect, useState, useRef } from 'react'
import {
  CircleHelp,
  Crosshair,
  Lightbulb,
  Maximize2,
  Minimize2,
  Timer,
  Trophy,
  Volume2,
  X,
} from 'lucide-react'
import { audio } from './audio'
import {
  degrees,
  GuitarContext,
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
import { fretLabel, Modal, PlayIcon, Select } from './ui'
import { NoteLens, Term } from './Theory'
import './board.css'

const Guitar3D = lazy(() => import('./Guitar3D'))

export type Spot = { s: number; f: number }
type BoardProps = {
  root: number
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
        label: numbered ? degrees[interval] : included && mode !== 13 ? spell(root, interval) : note,
        root: interval === 0 && !(positions && mode === 13),
      }
    }).filter((m) => m !== null)
  )
  return (
    <div className="guitar-viewport">
      <Suspense fallback={<div className="instrument-loading">正在加载指板…</div>}>
        <Guitar3D
          {...{ guitar, frets, overview, markers, active, playing }}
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
  const timer = useRef(0)
  const pointer = useRef('')
  const scrollBox = useRef<HTMLDivElement>(null)
  const high = follow && active?.length ? Math.max(...active.map((p) => p.f)) : 0
  const low = follow && active?.length ? Math.min(...active.map((p) => p.f).filter(Boolean)) : 0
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
                    ? spell(root, diff)
                    : names[midi % 12]
                const text = numbered ? degrees[diff] : note
                return (
                  <button
                    key={f}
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

const tasks: Record<number, string> = {
  0: '从下往上点最左侧的六个空弦音，跟着念 E、A、D、G、B、E。再试试 1 弦 3 品。',
  1: '在 1 弦上从空弦弹到 5 品，每次只走一品。找一找 E 到 F 和 F 到 G 分别走了几步。',
  2: '先弹 2 弦 5 品，再弹 1 弦空弦。观察下方的频率，找找还有哪两格能发出完全一样的音高。',
  3: '依次弹 6 弦 3 品、4 弦 5 品、2 弦 8 品。都是 G，频率每次会怎么变？',
  7: '交替弹 6 弦 3 品 G 和 5 弦 5 品 D。试着把这两个位置一起往右移两品。',
  12: '从 5 弦 3 品的 C 开始，沿弦往右弹亮起的音。观察相邻的音隔一品还是两品。',
  13: '先在 C 大调弹 3、1、2、5，再把根音改为 G，试着用同样的级数弹一遍。',
}

export default function Lab({ lesson, challengeOpen = false }: { lesson?: number; challengeOpen?: boolean }) {
  const standalone = lesson === undefined
  const frets = lesson === 3 ? 17 : lesson === 12 ? 15 : 12
  const [root, setRoot] = useSaved('root', standalone ? 9 : lesson === 3 || lesson === 7 ? 7 : 0, standalone)
  const [mode, setMode] = useSaved('mode', standalone ? 0 : lesson >= 12 ? 2 : 13, standalone)
  const [numbered, setNumbered] = useSaved('numbered', lesson === 13, standalone)
  const [note, setNote] = useState<Spot>()
  const [expanded, expand] = useState(false)
  const [hunt, challenge] = useState(challengeOpen)
  const [help, showHelp] = useState(false)
  const t = useTransport()
  const chord = mode >= 8 && mode < 13
  const first = root >= 4 ? root + 36 : root + 48
  const steps = scales[mode].steps
  // Use the four lowest sounding strings of a movable E or A shape.
  // In triads the third string of the shape doubles the root an octave up.
  const bass = first >= strings[4] ? 4 : 5
  const intervals = chord ? [0, 7, steps[3] ?? 12, steps[1] + 12] : [...steps, 12]
  const notes = intervals.map((n) => n + first)
  const spots = notes.map((n, i) => {
    const s = chord ? bass - i : strings.findIndex((v) => n >= v)
    return { s, f: n - strings[s] }
  })
  const current = t.playing ? spots[t.pos] : note
  const midi = current ? strings[current.s] + current.f : 0
  const distance = (midi - root + 12) % 12
  const sameNote =
    current &&
    strings
      .flatMap((base, s) => {
        const f = midi - base
        return s !== current.s && f >= 0 && f <= frets ? [{ s, f }] : []
      })
      .sort((a, b) => Math.abs(a.f - current.f) - Math.abs(b.f - current.f))[0]
  const named =
    mode !== 13 && scales[mode].steps.includes(distance) ? spell(root, distance) : names[midi % 12]
  function reset() {
    t.stop()
    setNote(undefined)
  }
  useEffect(() => {
    if (!expanded) return
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) expand(false)
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [expanded])
  function listen() {
    if (t.playing) {
      reset()
      return
    }
    setNote(undefined)
    if (chord) t.start(1, 1.8, (_, at) => strum(notes, at))
    else t.start(notes.length, 0.52, (i, at) => audio.note(notes[i], at, 0.55, 0.86, spots[i].s + 1))
  }
  return (
    <section className={'panel lab' + (expanded ? ' expanded' : '')}>
      <div className="lab-main">
        <div className="board-bar row spaced">
          <div className="row board-title">
            <BoardIcon />
            <h2>指板实验室</h2>
            <button className="icon help" aria-label="指板使用说明" onClick={() => showHelp(true)}>
              <CircleHelp size={17} />
            </button>
          </div>
          <button
            className="hunt-toggle"
            onClick={() => {
              reset()
              challenge(!hunt)
            }}
          >
            {hunt ? (
              <>
                <X size={15} />
                退出挑战
              </>
            ) : (
              <>
                <Crosshair size={15} />
                找音挑战
              </>
            )}
          </button>
          {!hunt && (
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
                    className={Number(numbered) === i ? 'on' : ''}
                    onClick={() => setNumbered(i === 1)}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            className="icon zoom"
            aria-label={expanded ? '收起指板' : '放大指板'}
            onClick={() => expand(!expanded)}
          >
            {expanded ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
          </button>
        </div>
        {hunt ? (
          <Hunt />
        ) : (
          <>
            {lesson !== undefined && tasks[lesson] && <p className="board-task">{tasks[lesson]}</p>}
            <Board
              follow
              playing={t.playing}
              flat={mode === 13 && !expanded}
              frets={frets}
              root={root}
              mode={mode}
              numbered={numbered}
              active={t.playing ? (chord ? spots : [spots[t.pos]]) : note ? [note] : undefined}
              onPick={(p) => {
                if (t.playing) t.stop()
                setNote(p)
              }}
            />
            <div className="row spaced board-bottom">
              <Legend root={root} />
              <div className="readout">
                {current ? (
                  <>
                    <strong>{pitch(midi, named)}</strong> {current.s + 1} 弦 {current.f} 品 <span>·</span>{' '}
                    {hz(midi).toFixed(1)} Hz
                  </>
                ) : (
                  <>
                    <Volume2 size={16} /> <span className="desk-instruction">点琴弦试听，拖动空白处换把位</span>
                    <span className="touch-instruction">点按试听 · 左右滑动查看高把位</span>
                  </>
                )}
              </div>
              <button className="outline play-scale" onClick={listen}>
                <PlayIcon active={t.playing} size={13} />
                {t.playing ? '停止播放' : chord ? '播放和弦' : '播放音阶'}
              </button>
            </div>
            <div className="lab-compare">
              <NoteLens root={root} mode={mode} midi={note && strings[note.s] + note.f} onOpen={t.stop} />
              {sameNote && note && !t.playing ? (
                <button
                  className="text-link"
                  onClick={() => {
                    t.stop()
                    audio.note(midi, undefined, 1.3, 0.86, sameNote.s + 1)
                    setNote(sameNote)
                  }}
                >
                  <Volume2 size={16} />在 {sameNote.s + 1} 弦 {sameNote.f} 品听同一个音
                </button>
              ) : (
                <span>
                  {numbered
                    ? '对照音名和级数，绿色的 ' + names[root] + ' 是 1。'
                    : '点下方的音，对照它在指板上的位置。'}
                </span>
              )}
              <Term topic="degree" label="怎么读级数" root={root} onOpen={t.stop} />
            </div>
            {chord && (
              <a
                className="chord-link text-link"
                href={
                  '#/tools/chords?root=' +
                  root +
                  '&type=' +
                  (mode - 8) +
                  (lesson !== undefined ? '&lesson=' + lesson : '')
                }
              >
                查看 {names[root]} {scales[mode].name}的指法与按弦手型 →
              </a>
            )}
            <div className="theory-strip">
              {scales[mode].steps.map((step) => (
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
                  <strong>{mode === 13 ? names[(root + step) % 12] : spell(root, step)}</strong>{' '}
                  {degrees[step]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {help && (
        <Modal title="像读六线谱一样读指板" close={() => showHelp(false)}>
          <p>
            最上面是最细的 1 弦，最下面是最粗的 6 弦。左边的 0
            代表空弦，往右每走一品，音高升一个半音。点任意位置都能听到声音。
          </p>
          <p>
            绿色是根音，紫色是其余构成音。切换「级数」可以看每个音离根音的距离。比如在 A 小调五声音阶里，C 是
            ♭3，比根音 A 高三个半音。
          </p>
          <p>先找到 6 弦 5 品的 A，再往右到 8 品的 C。交替弹几次，试试闭上眼睛哼出来。</p>
          <a
            className="primary"
            href="#/courses/0"
            onClick={() => {
              expand(false)
              showHelp(false)
            }}
          >
            从第一课开始
          </a>
        </Modal>
      )}
    </section>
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

function Hunt() {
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
  function start() {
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
      <div className="row spaced task">
        {target ? (
          <>
            <h3>
              在 {target.s + 1} 弦找到 <strong>{names[(strings[target.s] + target.f) % 12]}</strong>
            </h3>
            <div className="row">
              <b>{points} 分</b> · 连对 {combo} 次 <Timer size={17} />
              {remaining}s
            </div>
          </>
        ) : (
          <>
            <h3>{remaining === 0 ? '时间到！本轮 ' + points + ' 分' : '60 秒内，你能找对几个音？'}</h3>
            <div className="seg">
              <button className={!level ? 'on' : ''} onClick={() => range(5)}>
                前 5 品
              </button>
              <button className={level ? 'on' : ''} onClick={() => range(12)}>
                前 12 品
              </button>
            </div>
          </>
        )}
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
            <span className="muted">{message || '从空弦开始数，每品升高半音。'}</span>
            <button
              className="outline"
              disabled={hint}
              onClick={() => {
                reveal(true)
                audio.note(strings[target.s] + target.f)
                say(
                  '从空弦 ' +
                    names[strings[target.s] % 12] +
                    ' 起，向右走 ' +
                    target.f +
                    ' 品到 ' +
                    names[(strings[target.s] + target.f) % 12] +
                    '。'
                )
              }}
            >
              <Lightbulb size={15} />
              提示
            </button>
          </>
        ) : (
          <>
            <span className="muted">
              <Trophy size={16} />
              最佳 {best[level]} 分
              <span> · {level ? '包含升降音' : '只找自然音'}，连对有加分，提示后答对得 1 分。</span>
            </span>
            <button className="primary" onClick={start}>
              <Crosshair size={16} />
              {remaining === 0 ? '再来一局' : '开始挑战'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
