import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import {
  Box,
  Check,
  ChevronDown,
  CircleHelp,
  Volume2,
  LogOut,
  Guitar,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat2,
  Settings,
  SkipBack,
  Target,
  BookOpen,
  ArrowUpRight,
} from 'lucide-react'
import { Board, BoardIcon, type Spot } from './Board'
import { NoteLens, Term } from './Theory'
import TabScore from './TabScore'
import { audio } from './audio'
import { degrees, hz, names, pad, pitch, read, save, scales, spell, strings, useSaved, useTransport } from './music'
import { Modal, Select } from './ui'
import './studio.css'

const instructions = [
  '先拨绿色的主音，再试试用紫色的音接一句。',
  '适合清亮的流行乐句，先从根音走到高八度。',
  '听听第 3、4 级和第 7、1 级之间的半音。',
  '对比大调，留意降 3、降 6、降 7 带来的变化。',
  '在第 4 级和第 5 级之间，加一个短促的降 5 级。',
  '在小调的底色上，听听还原 6 级的明亮感。',
  '和自然大调比一比，留意最后的降 7 级。',
  '试着让升高的第 7 级回到主音。',
  '听一遍分解和弦，找找哪一个音重复了。',
  '比大三和弦低一品的三音，改变了整个和弦的色彩。',
  '跟着指板听大三度和小七度之间的张力。',
  '在大三和弦上叠加大七度，听它与根音的距离。',
  '把小三和弦和小七度连起来，再听完整的和弦。',
  '相邻两品相差半音。点击任意位置，查看音名和实际音高。',
]

const isChord = (mode: number) => mode >= 8 && mode <= 12

function makeStudy(root: number, mode: number) {
  const steps = scales[mode].steps
  const low = root >= 4 ? root + 36 : root + 48
  const chord = isChord(mode)
  const bass = low >= 45 ? 4 : 5
  const anchor = low - strings[5]
  const tonic = names[root]
  const label =
    mode === 13 ? '' : tonic + ['m', '', '', 'm', 'm', 'm', '7', 'm', '', 'm', '7', 'maj7', 'm7'][mode]
  let groups: number[][][]
  if (chord) {
    const shape = [0, 7, steps[3] ?? 12, steps[1] + 12].map((n, i) => [
      bass - i + 1,
      low + n - strings[bass - i],
    ])
    groups = [
      ...shape.map((n) => [n]),
      shape,
      [],
      shape,
      [],
      ...shape
        .slice()
        .reverse()
        .map((n) => [n]),
      shape,
      [],
      [],
      [],
    ]
  } else {
    // Pick a compact fingering, preferring one position across strings.
    const length = steps.length
    const up = Array.from({ length: mode === 13 ? 13 : 8 }, (_, i) => {
      const midi = low + steps[i % length] + 12 * Math.floor(i / length)
      const minFret = mode === 0 ? anchor : Math.max(0, anchor - 1)
      const line = strings.findIndex((v) => midi - v >= minFret)
      return [line + 1, midi - strings[line]]
    })
    const run = mode === 13 ? [...up, up[7], up[4], up[0]] : [...up, ...up.slice().reverse()]
    groups = run.map((n) => [n])
  }
  const positions = groups.flat().map(([s, f]) => ({ s: s - 1, f }))
  return {
    groups,
    positions,
    frets: Math.max(12, ...positions.map((p) => p.f)),
    chords: [label, label],
    chord,
  }
}

const stamp = (v: number) => Math.floor(v / 60) + ':' + pad(Math.floor(v % 60))

// A detour to a lesson or jam unmounts Studio. Keep the unfinished run in this tab only.
let coachSession: { root: number; mode: number; cursor: number; misses: number } | undefined

export default function Studio() {
  const [root, setRoot] = useState(() => coachSession?.root ?? read('root', 9))
  const [mode, setMode] = useState(() => coachSession?.mode ?? read('mode', 0))
  const [overview, view] = useState(false)
  const [fallback, unavailable] = useState(false)
  const [numbered, number] = useSaved('numbered', false)
  const [bpm, tempo] = useSaved('practice.tempo', 88)
  const [speed, rate] = useSaved('practice.speed', 1)
  const [clickTrack, metronome] = useSaved('practice.click', false)
  const [loop, repeat] = useSaved('practice.loop', false)
  const [options, configure] = useState(false)
  const [draft, edit] = useState<{ root: number; mode: number }>()
  const [coach, follow] = useState(() => !!coachSession)
  const [misses, miss] = useState(() => coachSession?.misses ?? 0)
  const [feedback, say] = useState('')
  const [cursor, move] = useState(() => coachSession?.cursor ?? 0)
  const [spot, highlight] = useState<Spot>()
  const [offset, seek] = useState(0)
  const [finished, end] = useState(false)
  useEffect(() => {
    coachSession = coach && !finished ? { root, mode, cursor, misses } : undefined
  }, [coach, finished, root, mode, cursor, misses])
  const t = useTransport()
  const { groups, positions, frets, chords, chord } = useMemo(() => makeStudy(root, mode), [root, mode])
  const timing = useRef({ bpm, speed, clickTrack })
  timing.current = { bpm, speed, clickTrack }
  const len = groups.length
  const at = t.playing ? (offset + t.pos) % len : cursor
  const target = coach && !finished ? groups[at][0] : undefined
  const active = spot && !t.playing ? [spot] : coach && finished ? [] : groups[at].map(([s, f]) => ({ s: s - 1, f }))
  const offScore = spot && !groups[at].some(([s, f]) => s === spot.s + 1 && f === spot.f)
  const touched = !t.playing && !coach && !finished && spot
  const midi = touched ? strings[touched.s] + touched.f : undefined
  const effectiveBpm = bpm * speed
  const pause = () => {
    if (t.playing) {
      t.stop()
      move(at)
    }
  }
  function studyPitch(midi: number) {
    const step = (midi - root) % 12
    return pitch(midi, mode !== 13 && scales[mode].steps.includes(step) ? spell(root, step) : undefined)
  }
  const delay = () => 30 / timing.current.bpm / timing.current.speed
  function pluck(i: number, time: number) {
    groups[i].forEach(([s, f], j) =>
      audio.note(
        strings[s - 1] + f,
        time + j * 0.016,
        delay() * (groups[i].length > 1 ? 2.1 : 1.65),
        groups[i].length > 1 ? 0.47 : 0.86,
        s
      )
    )
  }
  function start(from: number, cycle = loop) {
    highlight(undefined)
    end(false)
    seek(from)
    move(from)
    say('')
    t.start(
      cycle ? len : len - from,
      delay,
      (i, time) => {
        const idx = (from + i) % len
        if (timing.current.clickTrack && idx % 2 === 0) audio.drum(idx % 8 ? 'click' : 'accent', time, 0.52)
        pluck(idx, time)
      },
      cycle,
      () => {
        move(len - 1)
        end(true)
      }
    )
  }
  function stop(i = 0) {
    t.stop()
    move(i)
    highlight(undefined)
    end(false)
    say('')
  }
  function go(i: number, listen = true) {
    if (coach) {
      const [s, f] = groups[i][0]
      const sound = strings[s - 1] + f
      audio.pluck(sound, s)
      if (finished) highlight({ s: s - 1, f })
      else say(i === at ? '听完后，在指板上弹出这个音。' : `试听第 ${i + 1} 音 · ${studyPitch(sound)}，跟弹进度不变。`)
      return
    }
    if (t.playing && !listen) start(i)
    else {
      stop(i)
      if (listen) {
        const group = groups[i]
        if (group.length === 1) {
          const [[s, f]] = group
          highlight({ s: s - 1, f })
          audio.pluck(strings[s - 1] + f, s)
        } else pluck(i, audio.now() + 0.02)
      }
    }
  }
  function playNote(note: Spot) {
    if (coach && finished) {
      highlight(note)
      return
    }
    if (target) {
      const [s, f] = target
      if (note.f !== f || note.s !== s - 1) {
        miss(misses + 1)
        const expected = strings[s - 1] + f
        const given = strings[note.s] + note.f
        const actual = studyPitch(given)
        say(
          given === expected
            ? '音高对了，再换到谱上标的那根弦。'
            : note.s !== s - 1
              ? `刚才弹的是 ${note.s + 1} 弦上的 ${actual}，换到 ${s} 弦试试。`
              : `${actual} ${given < expected ? '偏低' : '偏高'} ${Math.abs(given - expected)} 个半音，向${given < expected ? '右' : '左'}移 ${Math.abs(f - note.f)} 品。`
        )
      } else if (at === len - 1) {
        end(true)
        say(
          `完成 ${len} 个音！` +
            (misses ? '共纠正 ' + misses + ' 次，换个调再试试。' : '一次全对，换个调再试试。')
        )
      } else {
        move(at + 1)
        say('')
      }
      return
    }
    if (t.playing) t.stop()
    const found = groups.findIndex((g) => g.some(([s, f]) => s === note.s + 1 && f === note.f))
    move(found >= 0 ? found : at)
    highlight(note)
    end(false)
    say('')
  }
  const title = names[root] + ' ' + scales[mode].name
  const startCoach = () => {
    stop()
    miss(0)
    follow(true)
  }
  const changed = draft && (draft.root !== root || draft.mode !== mode)
  const draftChord = draft && isChord(draft.mode)
  return (
    <section className="studio" aria-label="互动练习室">
      <div className="page-heading studio-top">
        <div className="study-title">
          <div className="study-heading">
            <h1>
              <button onClick={() => edit({ root, mode })} aria-label={title + '，选择练习'}>
                {title}
                <ChevronDown size={23} />
              </button>
            </h1>
            <NoteLens root={root} mode={mode} onOpen={pause} />
          </div>
          <p aria-live="polite">
            {target ? (
              <>
                <strong className="coach-target">
                  {studyPitch(strings[target[0] - 1] + target[1])} · {target[0]} 弦 {target[1] ? target[1] + ' 品' : '空弦'}
                </strong>
                {feedback || '在指板上弹出目标音。点谱试听不会跳过当前音。'}
              </>
            ) : feedback || (touched && midi ? (
                <>
                  <strong>{studyPitch(midi)}</strong>
                  <span className="spot-frequency">
                    {' '}
                    · {touched.s + 1} 弦 {touched.f} 品 · {hz(midi).toFixed(1)} Hz ·{' '}
                  </span>
                  <NoteLens root={root} mode={mode} midi={midi} onOpen={pause} />
                </>
              ) : numbered ? (
                '把 ' + names[root] + ' 记作 1。点亮指板上的数字，听它和起点相隔多远。'
              ) : (
                instructions[mode]
              ))}
          </p>
        </div>
        <div className="studio-switch">
          {fallback ? (
            <span className="muted">平面指板 · WebGL 不可用</span>
          ) : (
            <div className="view-tabs">
              <button aria-pressed={!overview} onClick={() => view(false)}>
                <BoardIcon />
                指板视图
              </button>
              <button aria-pressed={overview} onClick={() => view(true)}>
                <Box size={21} />
                全景视图
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="stage">
        <Board
          {...{ root, mode, active, numbered, overview, frets, positions }}
          playing={t.playing || !!target}
          follow
          onPick={playNote}
          onUnavailable={() => unavailable(true)}
        />
      </div>
      <div className={coach ? 'console coaching' : 'console'}>
        <TabScore
          steps={groups}
          active={(coach && finished) || offScore ? -1 : at}
          bpm={effectiveBpm}
          chords={chords}
          onSelect={(i) => go(i)}
        />
        {coach ? (
          <div className="transport coach-transport">
            <button className="primary" onClick={finished ? startCoach : () => go(at)}>
              {finished ? <Repeat2 /> : <Volume2 />}
              {finished ? '再来一遍' : '听目标音'}
            </button>
            <div className="coach-progress">
              <span>{finished ? '已完成' : '已弹对'} {finished ? len : at} / {len}</span>
              <div
                role="progressbar"
                aria-label="跟弹进度"
                aria-valuenow={finished ? len : at}
                aria-valuemax={len}
              >
                {groups.map((_, i) => (
                  <i key={i} className={finished || i < at ? 'done' : i === at ? 'next' : ''} />
                ))}
              </div>
            </div>
            <button
              className="coach-exit"
              onClick={() => {
                stop(finished ? 0 : at)
                follow(false)
              }}
            >
              <LogOut />
              退出跟弹
            </button>
          </div>
        ) : (
          <div className="transport">
            <button
              className="master"
              aria-label={t.playing ? '暂停' : '播放练习'}
              title="播放或暂停"
              onClick={() => (t.playing ? stop(at) : start(finished ? 0 : at))}
            >
              {t.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <button aria-label="回到开头" title="回到开头" onClick={() => go(0, false)}>
              <SkipBack fill="currentColor" />
            </button>
            <button
              aria-label="循环播放"
              title="循环播放"
              aria-pressed={loop}
              onClick={() => {
                repeat(!loop)
                if (t.playing) start(at, !loop)
              }}
            >
              <Repeat2 />
            </button>
            <div className="scrub">
              <span>
                {stamp(((finished ? len : at) * 30) / effectiveBpm)} / {stamp((len * 30) / effectiveBpm)}
              </span>
              <input
                type="range"
                style={{ '--progress': (finished ? 100 : (at * 100) / (len - 1)) + '%' } as CSSProperties}
                aria-label="练习进度"
                min="0"
                max={len - 1}
                value={finished ? len - 1 : at}
                onChange={(e) => go(+e.target.value, false)}
              />
            </div>
            <div className="pulse-box">
              <button
                className="pulse"
                title="播放时加入节拍器"
                aria-label="节拍器"
                aria-pressed={clickTrack}
                onClick={() => metronome(!clickTrack)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  aria-hidden
                >
                  <path d="M15.5 9 14 3h-4L5 21h15l-2-8M7 17h11M12 17l8-13m-4 2 4 2" />
                </svg>
                <span className="beats">
                  {[0, 1, 2, 3].map((i) => (
                    <i key={i} className={t.playing && Math.floor(at / 2) % 4 === i ? 'now' : ''} />
                  ))}
                </span>
                <span>{clickTrack ? '开' : '关'}</span>
              </button>
              <button
                className="tempo-button"
                title="练习设置"
                aria-label={`练习设置 · ${effectiveBpm} BPM`}
                onClick={() => configure(true)}
              >
                <Settings />
                {effectiveBpm} <small>BPM</small>
              </button>
            </div>
            <Select
              label="播放倍速"
              value={[0.5, 0.75, 1, 1.25, 1.5].indexOf(speed)}
              options={['0.5×', '0.75×', '1.0×', '1.25×', '1.5×']}
              onChange={(i) => rate([0.5, 0.75, 1, 1.25, 1.5][i])}
            />
            {!chord && (
              <button
                className="coach-button"
                aria-label="逐音跟弹"
                title="逐音跟弹"
                onClick={startCoach}
              >
                <Target />
                <span>逐音跟弹</span>
              </button>
            )}
          </div>
        )}
      </div>
      {draft && (
        <Modal title="选择练习" close={() => edit(undefined)}>
          <div className="study-list">
            <div className="tone-choice">
              <Select
                label="调性"
                options={names}
                value={draft.root}
                onChange={(value) => edit({ ...draft, root: value })}
              />
              <Select
                label={draftChord ? '和弦' : '音阶'}
                options={scales.map((s) => s.name)}
                value={draft.mode}
                onChange={(value) => edit({ ...draft, mode: value })}
              />
            </div>
            {draft.mode !== 13 && (
              <div className="study-notes">
                {scales[draft.mode].steps.map((step, i) => (
                  <button
                    key={step}
                    onClick={() => audio.note((draft.root >= 4 ? draft.root + 48 : draft.root + 60) + step)}
                    title="试听"
                  >
                    <b>{spell(draft.root, step)}</b>
                    {i === 0 ? (draftChord ? '根音' : '主音') : degrees[step] + ' 级'}
                  </button>
                ))}
              </div>
            )}
            <p>{instructions[draft.mode]}</p>
            <div className="study-links row">
              <a
                className="text-link"
                href={
                  '#/courses/' +
                  (draftChord ? (draft.mode > 9 ? 11 : 8) : draft.mode === 13 ? 1 : draft.mode <= 1 ? 14 : 12)
                }
              >
                <BookOpen />
                {draftChord
                  ? '和弦是怎么构成的？'
                  : draft.mode === 13
                    ? '一品到底有多远？'
                    : draft.mode <= 1
                      ? '用五声音阶开始即兴'
                      : '怎样推导一条音阶？'}
                <ArrowUpRight />
              </a>
              {draftChord && (
                <a className="text-link" href={'#/tools/chords?root=' + draft.root + '&type=' + (draft.mode - 8)}>
                  <Guitar />
                  查看和弦指法
                  <ArrowUpRight />
                </a>
              )}
            </div>
            <div className="study-apply row">
              {changed && coach && !finished && <span>应用后将结束当前跟弹</span>}
              <button className="outline" onClick={() => edit(undefined)}>取消</button>
              <button
                className="primary"
                onClick={() => {
                  if (changed) {
                    stop()
                    follow(false)
                    setMode(draft.mode)
                    setRoot(draft.root)
                    save('mode', draft.mode)
                    save('root', draft.root)
                  }
                  edit(undefined)
                }}
              >
                <Check size={16} />
                应用
              </button>
            </div>
          </div>
        </Modal>
      )}
      {options && (
        <Modal title="练习设置" close={() => configure(false)}>
          <div className="studio-options">
            <div className="row spaced">
              <strong>谱面原速</strong>
              <div className="row">
                <button
                  className="icon"
                  aria-label="减慢"
                  disabled={bpm <= 40}
                  onClick={() => tempo(bpm - 1)}
                >
                  <Minus />
                </button>
                {bpm} BPM
                <button
                  className="icon"
                  aria-label="加快"
                  disabled={bpm >= 200}
                  onClick={() => tempo(bpm + 1)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            <input
              aria-label="练习速度"
              type="range"
              min="40"
              max="200"
              value={bpm}
              onChange={(e) => tempo(+e.target.value)}
            />
            <div className="row studio-presets">
              {[60, 80, 100, 120, 160].map((n) => (
                <button key={n} aria-pressed={bpm === n} onClick={() => tempo(n)}>
                  {n}
                </button>
              ))}
            </div>
            <div className="row spaced studio-rate">
              <span>
                实际速度　{bpm} × {speed} = <b>{effectiveBpm}</b>{' '}
                <Term topic="tempo" label="BPM" onOpen={pause} />
              </span>
              <button disabled={speed === 1} onClick={() => rate(1)}>
                恢复 1×
              </button>
            </div>
            <div className="row spaced">
              <strong>指板标记</strong>
              <div className="seg">
                {['音名', '级数'].map((v, i) => (
                  <button key={v} className={i === +numbered ? 'on' : ''} onClick={() => number(!!i)}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <p>
              <CircleHelp size={16} /> 灯光每拍走一格，第一拍加重。谱上每拍有两格，
              <Term topic="subdivision" label="怎么数拍" onOpen={pause} />？
              <br />
              最上方是 1 弦，空弦记作 0。
              <Term topic="degree" label="级数" onOpen={pause} /> 表示和起点的关系。
              {!chord && '点「逐音跟弹」，按提示逐个找音。'}
            </p>
            <button className="primary" onClick={() => configure(false)}>
              完成
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
