import { Fragment, useState } from 'react'
import {
  ArrowRight,
  Check,
  ArrowUpDown,
  AudioLines,
  BookOpen,
  Delete,
  Layers,
  MoveHorizontal,
  Lightbulb,
  RefreshCw,
  Trophy,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import { audio } from './audio'
import TabScore from './TabScore'
import { Term } from './Theory'
import { echoFrets, names, pitch, scales, spell, strings, strum, useSaved, useTransport } from './music'
import { PlayIcon } from './ui'
import { lessons } from './Courses'
import './practice.css'
import './ear.css'

const games = [
  [
    '辨高低',
    '第二个音比第一个音怎么样？',
    '先轻轻哼出第一个音，保持住。听第二个音时，感受自己的声音要往哪边移。',
    6,
  ],
  [
    '听音程',
    '两个音之间隔了多远？',
    '同一根弦上，每挪一品，音高就差一个半音。从第一个音往上数，两品是大二度，三品是小三度，四品是大三度，七品是纯五度。',
    6,
  ],
  [
    '猜和弦',
    '听听这是哪种和弦。',
    '点「分解试听」，注意第二个音。大三和弦里，它比第一个音高四个半音，小三和弦里只高三个半音。属七和弦在大三和弦上又多了一个音。',
    8,
  ],
  [
    '旋律回声',
    '按顺序弹回刚才听到的音。',
    '只用 2 弦。先哼出整句，找到第一个音后，一次只找下一个。可以反复试听。',
    17,
  ],
] as const
const options = [
  ['更低', '一样高', '更高'],
  ['大二度', '小三度', '大三度', '纯五度'],
  ['大三和弦', '小三和弦', '属七和弦'],
]
const distances = [2, 3, 4, 7]
const rand = (n: number) => Math.floor(Math.random() * n)

function question(mode: number) {
  const root = (mode === 0 ? 46 : 45) + rand(12)
  const answer = rand(options[mode]?.length || 1)
  const jump = 1 + rand(6)
  const samples =
    mode === 0
      ? [-jump, 0, jump].map((n) => [root, root + n])
      : mode === 1
        ? distances.map((n) => [root, root + n])
        : mode === 2
          ? scales.slice(8, 11).map((s) => s.steps.map((n) => n + root))
          : []
  const notes =
    mode === 3 ? Array.from({ length: 4 }, () => 59 + echoFrets[rand(echoFrets.length)]) : samples[answer]
  return { answer, root, samples, notes }
}

type Question = ReturnType<typeof question>
type Playback = 'normal' | 'slow' | 'compare' | 'input' | number

function feedback(mode: number, q: Question, picked: number, typed: number[], i: number) {
  if (mode === 3) {
    const delta = q.notes[i] - typed[i]
    return `在 2 弦从 ${pitch(typed[i])} 往${delta > 0 ? '高' : '低'}品移 ${Math.abs(delta)} 品，到 ${pitch(q.notes[i])}。`
  }
  if (mode === 2) {
    const third = spell(q.root % 12, q.notes[1] - q.root)
    const seventh = spell(q.root % 12, 10)
    const change = (picked === 1) !== (q.answer === 1)
    const focus = change
      ? `第二个音从 ${spell(q.root % 12, q.samples[picked][1] - q.root)} ${picked === 1 ? '升' : '降'}半音到 ${third}，在同一根弦上只差一品。`
      : `三音 ${third} 比根音高 ${q.notes[1] - q.root} 个半音。同一根弦上，一品就是一个半音。`
    if (q.answer === 2) return focus + `在大三和弦上加小七度音 ${seventh}，得到属七和弦。`
    if (picked === 2) return focus + `原题没有最后那个 ${seventh}。`
    return focus
  }
  const delta = q.notes[1] - q.root
  const movement = delta ? `${delta > 0 ? '往高品' : '往低品'}移 ${Math.abs(delta)} 品` : '原地再弹一次'
  const fix = q.notes[1] - q.samples[picked][1]
  return (
    `同一根弦上，${movement}。` +
    (fix
      ? `原题的第二个音比所选示例${fix > 0 ? '高' : '低'} ${Math.abs(fix)} 个半音。`
      : '一品正好是一个半音。')
  )
}

function fresh(mode: number, retry?: Question[]) {
  return {
    questions: retry ?? Array.from({ length: 5 }, () => question(mode)),
    review: !!retry,
    missed: [] as number[],
    round: 1,
    points: 0,
    streak: 0,
    heard: false,
    picked: -1,
    typed: [] as number[],
    firstTry: undefined as number[] | undefined,
    corrected: 0,
    complete: false,
  }
}

// The same shape for every note lets learners follow each attack without giving away the pitch.
function ListeningTrace({ count, position }: { count: number; position: number }) {
  return (
    <div className="listening-trace" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <svg viewBox="0 0 280 112" key={i} className={position === i ? 'sounding' : ''}>
          {Array.from({ length: 17 }, (_, k) => {
            const y = (k - 8) * 5.6
            return (
              <path
                key={k}
                d={`M0 56 C48 56 52 ${56 + y} 82 ${56 + y} S125 ${56 - y} 153 ${56 - y} S195 ${56 + y * .6} 218 ${56 + y * .6} S246 56 280 56`}
              />
            )
          })}
        </svg>
      ))}
    </div>
  )
}

export default function Ear({ lesson, echo: returnToEcho }: { lesson?: number; echo: boolean }) {
  const [mode, setMode] = useSaved(
    'earMode',
    returnToEcho ? 3 : lesson === 6 ? 1 : 0,
    lesson === undefined && !returnToEcho
  )
  const [sessions, store] = useSaved<Record<number, ReturnType<typeof fresh>>>('earSessions', {})
  const [initial] = useState(() => games.map((_, i) => fresh(i)))
  const session = sessions[mode] ?? initial[mode]
  const { questions, review, round, points, streak, heard, picked, typed, complete, missed } = session
  const { firstTry, corrected = 0 } = session
  const q = questions[round - 1]
  const last = round === questions.length
  const [best, saveBest] = useSaved('best', [0, 0, 0, 0])
  const [hint, showHint] = useState(false)
  const [playback, setPlayback] = useState<Playback>('normal')
  const t = useTransport()
  function update(patch: Partial<typeof session>) {
    store((prev) => ({ ...prev, [mode]: { ...(prev[mode] ?? session), ...patch } }))
  }
  const echo = mode === 3
  const answered = picked >= 0
  const graded = answered ? round : round - 1
  const wrong = typed.findIndex((n, i) => n !== q.notes[i])
  const correct = echo ? wrong < 0 : picked === q.answer
  const retry = echo && answered && !correct
  const exampleRoot = (retry ? Math.min(typed[wrong], q.notes[wrong]) : q.notes[0]) % 12
  const game = games[mode]
  const comparing = t.playing && playback === 'compare'
  const span = mode === 2 ? 1 : q.notes.length
  const mine = (comparing && t.pos < span) || (t.playing && playback === 'input')
  const option = mine ? picked : t.playing && typeof playback === 'number' ? playback : q.answer
  const sounding = echo ? (mine ? typed : q.notes) : q.samples[option]
  const position = comparing ? t.pos % span : t.pos
  // Use one string for every alternative so the fret numbers remain comparable.
  const lowest = echo ? 59 : Math.min(...q.samples.flat())
  const string = strings.findIndex((midi) => midi <= lowest) + 1
  const normal = t.playing && playback === 'normal'
  const slower = t.playing && playback === 'slow'
  function listen(take: Playback = 'normal', target = q) {
    if (target === q && t.playing && take === playback) return t.stop()
    setPlayback(take)
    update({ heard: true })
    if (mode === 2 && take === 'slow') {
      t.start(target.notes.length, 0.55, (i, at) => audio.note(target.notes[i], at, 1.2))
      return
    }
    const slow = take === 'slow'
    const answer = typeof take === 'number' ? target.samples[take] : target.notes
    const pickedNotes = echo ? typed : q.samples[picked]
    const count = take === 'compare' ? span * 2 : take === 'input' ? typed.length : span
    let beat = 0
    const interval = () => {
      if (mode === 2) return 1.85
      if (take === 'compare' && ++beat === span) return 1.05
      return slow ? 0.92 : 0.63
    }
    t.start(count, interval, (i, at) => {
      const notes = take === 'input' || (take === 'compare' && i < span) ? pickedNotes : answer
      if (mode === 2) strum(notes, at, 1.3, 0.7, take === 'compare' ? 0.14 : 0.028)
      else audio.note(notes[i % span], at, slow ? 0.82 : 0.48, 0.86, echo ? 2 : undefined)
    })
  }
  function respond(i: number) {
    if (answered || !heard) return
    t.stop()
    showHint(false)
    if (firstTry) {
      // Replaying a melody never changes its first score or removes it from the review queue.
      update({ picked: i, corrected: corrected + Number(correct) })
      return
    }
    const ok = echo ? correct : i === q.answer
    const total = points + Number(ok)
    update({
      picked: i,
      points: total,
      streak: ok ? streak + 1 : 0,
      missed: ok ? missed : [...missed, round - 1],
    })
    if (last && !review && total > best[mode]) saveBest(best.map((v, k) => (k === mode ? total : v)))
  }
  function changeMode(i: number) {
    if (mode === i) return
    t.stop()
    setMode(i)
    showHint(false)
  }
  function next() {
    if (last) {
      t.stop()
      update({ complete: true })
      return
    }
    showHint(false)
    update({ round: round + 1, picked: -1, typed: [], firstTry: undefined })
    listen('normal', questions[round])
  }
  let prompt: string = firstTry ? '再听一次，弹回这四个音。' : game[1]
  if (retry) prompt = `第 ${wrong + 1} 个音偏${typed[wrong] > q.notes[wrong] ? '高' : '低'}了`
  else if (answered && correct) prompt = firstTry ? '这次弹对了！' : '听对了！'
  else if (answered) prompt = '再对比一下'
  const noteButtons = answered && (
    <div className="ear-notes">
      <div>
        {sounding.map((n, i) => {
          const jump = n - sounding[i - 1]
          return (
            <Fragment key={i}>
              {i > 0 && !echo && (
                <span className="ear-step">
                  {jump === 0 ? '同音' : (jump > 0 ? '+' : '−') + Math.abs(jump) + ' 品'}
                </span>
              )}
              <button
                data-active={t.playing && ((mode === 2 && !slower) || position === i)}
                onClick={() => {
                  t.stop()
                  audio.note(n, undefined, 1, 0.86, string)
                }}
              >
                <b>{pitch(n, mode === 1 || mode === 2 ? spell(q.root % 12, n - q.root) : names[n % 12])}</b>
                {string} 弦 {n - strings[string - 1]} 品
              </button>
            </Fragment>
          )
        })}
      </div>
      {mine ? '你的答案' : option === q.answer ? '原题' : '对照'}
      {echo ? ' · 点音名单听' : ' · ' + options[mode][option] + ' · 点音名单听'}
    </div>
  )
  return (
    <>
      <div className="page-heading ear-heading">
        <h1>听音训练</h1>
        <div className="row">
          {lesson !== game[3] && (
            <a className="text-link" href={'#/courses/' + game[3]}>
              <BookOpen size={16} />
              第 {game[3] + 1} 课 · {lessons[game[3]].title}
            </a>
          )}
          <a href="#/tab" className="text-link">
            导入录音做听写
            <ArrowRight size={15} />
          </a>
        </div>
      </div>
      <div className="ear-station">
        <div className="ear-modes">
          {games.map(([title], i) => {
            const Icon = [ArrowUpDown, MoveHorizontal, Layers, AudioLines][i]
            const saved = sessions[i]
            return (
              <button
                key={i}
                aria-pressed={mode === i}
                onClick={() => changeMode(i)}
              >
                <Icon size={18} />
                {title}
                {i !== mode && saved && !saved.complete ? (
                  <small>
                    {saved.review ? '错题 ' : ''}{saved.round}/{saved.questions.length}
                  </small>
                ) : best[i] > 0 ? (
                  <small>最佳 {best[i]}/5</small>
                ) : null}
              </button>
            )
          })}
        </div>
        <section className="ear-game" data-answered={answered && !complete}>
          <div className="row spaced ear-top">
            <span>
              {review ? '错题 ' : '第 '}
              {round} / {questions.length} 题
            </span>
            <div className="pips">
              {questions.map((_, i) => (
                <i key={i} className={missed.includes(i) ? 'missed' : i < graded ? 'fill' : ''} />
              ))}
            </div>
            <span className="row">
              <Zap size={16} fill="currentColor" />
              {echo && '首答'}连对 {streak} 题
            </span>
          </div>
          {complete ? (
            <div className="congrats">
              <Trophy size={54} />
              <h2>{points === questions.length ? '全对！耳朵很灵。' : '完成一组训练'}</h2>
              <p>
                {review ? '错题重练' : game[0]} · {echo ? '首答正确' : '答对'} {points} / {questions.length}{' '}
                题{corrected > 0 && ` · 重弹成功 ${corrected} 题`}
              </p>
              <div className="row">
                {missed.length > 0 && (
                  <button
                    className="primary"
                    onClick={() =>
                      update(
                        fresh(
                          mode,
                          missed.map((i) => questions[i])
                        )
                      )
                    }
                  >
                    重练 {missed.length} 道错题
                  </button>
                )}
                <button className={missed.length ? 'outline' : 'primary'} onClick={() => update(fresh(mode))}>
                  <RefreshCw size={16} />
                  再练一组
                </button>
                <button className="outline" onClick={() => changeMode((mode + 1) % 4)}>
                  下个挑战
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          ) : (
            <>
              <h2 aria-live="polite">{prompt}</h2>
              {answered && echo && (
                <div className="echo-score">
                  <span>{mine ? '你的答案' : '原题'} · 点谱试听</span>
                  <TabScore
                    compact
                    division={1}
                    steps={sounding.map((n) => [[2, n - 59]])}
                    active={position}
                    onSelect={(i) => {
                      t.stop()
                      audio.note(sounding[i], undefined, 1, 0.86, 2)
                    }}
                  />
                </div>
              )}
              {!echo && noteButtons}
              {!answered && (
                <ListeningTrace
                  count={span}
                  position={t.playing ? (mode === 2 ? 0 : position) : -1}
                />
              )}
              <div className="row listen">
                <button
                  className={answered || heard ? 'outline' : 'primary'}
                  onClick={() => listen()}
                >
                  <PlayIcon active={normal} />
                  {normal ? '停止播放' : heard ? '再听一次' : '播放题目'}
                </button>
                <button className={'outline' + (slower ? ' active' : '')} onClick={() => listen('slow')}>
                  {slower ? '停止试听' : mode === 2 ? '分解试听' : '慢速试听'}
                </button>
                {answered && !correct && (
                  <button
                    className={'outline' + (comparing ? ' active' : '')}
                    onClick={() => listen('compare')}
                  >
                    <PlayIcon active={comparing} />
                    {comparing ? '停止对比' : firstTry ? '听这次重弹 → 原题' : '听我的答案 → 原题'}
                  </button>
                )}
                {!answered && (
                  <button className="hint-button" aria-expanded={hint} onClick={() => showHint(!hint)}>
                    <Lightbulb size={16} />
                    {hint ? '收起提示' : '提示'}
                  </button>
                )}
              </div>
              {hint && (
                <p className="ear-hint">
                  {game[2]}
                  <Term
                    topic={mode === 2 ? 'third' : mode === 1 ? 'interval' : 'semitone'}
                    label={mode === 2 ? '比较大小三度' : mode === 1 ? '试听音程' : '听听相邻两品'}
                    onOpen={t.stop}
                  />
                </p>
              )}
              {echo && !answered && (
                <div className="echo-area">
                  <div className="echo-seq">
                    {q.notes.map((_, i) => (
                      <b key={i} data-active={mine && position === i}>
                        {typed[i] ? typed[i] - 59 : '–'}
                      </b>
                    ))}
                    <button
                      className="icon"
                      aria-label="退一格"
                      disabled={!typed.length}
                      onClick={() => {
                        t.stop()
                        update({ typed: typed.slice(0, -1) })
                      }}
                    >
                      <Delete size={19} />
                    </button>
                  </div>
                  <div className="echo-notes">
                    {echoFrets.map((f) => (
                      <button
                        key={f}
                        disabled={!heard || typed.length === q.notes.length}
                        onClick={() => {
                          t.stop()
                          audio.note(59 + f, undefined, 1, 0.86, 2)
                          update({ typed: [...typed, 59 + f] })
                        }}
                      >
                        <strong>{names[(59 + f) % 12]}</strong>2 弦 {f} 品
                      </button>
                    ))}
                  </div>
                  <div className="row listen">
                    <button className="outline" disabled={!typed.length} onClick={() => listen('input')}>
                      <PlayIcon active={mine} />
                      {mine ? '停止回放' : '回放我的输入'}
                    </button>
                    <button className="primary" disabled={typed.length !== 4} onClick={() => respond(0)}>
                      {firstTry ? '核对重弹' : '核对答案'}
                    </button>
                  </div>
                </div>
              )}
              {!echo && (
                <div className="ear-options">
                  {options[mode].map((o, i) => (
                    <button
                      key={o}
                      disabled={!heard}
                      title={answered ? '试听' + o : undefined}
                      className={answered ? (i === q.answer ? 'yes' : i === picked ? 'no' : '') : ''}
                      data-active={answered && t.playing && option === i}
                      onClick={() => (answered ? listen(i) : respond(i))}
                    >
                      {answered &&
                        (i === q.answer ? (
                          <Check size={17} />
                        ) : i === picked ? (
                          <X size={17} />
                        ) : (
                          <Volume2 size={16} />
                        ))}
                      {o}
                    </button>
                  ))}
                </div>
              )}
              {answered && (
                <div className="result">
                  <div>
                    {echo && correct ? (
                      <a className="outline" href={'#/tab?echo=' + q.notes.map((n) => n - 59).join('')}>
                        给这四个音配和弦 <ArrowRight size={14} />
                      </a>
                    ) : (
                      <p>
                        {feedback(mode, q, picked, typed, wrong)}
                        <Term
                          topic={
                            mode === 2
                              ? q.answer === 2
                                ? 'seventh'
                                : 'third'
                              : mode === 1
                                ? 'interval'
                                : 'semitone'
                          }
                          label={
                            retry
                              ? `对照第 ${wrong + 1} 个音`
                              : mode === 2
                                ? '听懂和弦'
                                : mode === 1
                                  ? '理解音程'
                                  : '理解半音'
                          }
                          root={exampleRoot}
                          detail={
                            retry
                              ? `先听你弹的 ${pitch(typed[wrong])}，再听原题的 ${pitch(q.notes[wrong])}。两个音相差 ${Math.abs(typed[wrong] - q.notes[wrong])} 个半音。`
                              : undefined
                          }
                          spelling={retry ? names.map((_, i) => names[(exampleRoot + i) % 12]) : undefined}
                          pitches={
                            retry
                              ? [typed[wrong], q.notes[wrong]]
                              : mode === 1 || mode === 2
                                ? q.notes
                                : [q.notes[0], q.notes[0] + 1, q.notes[0] + 2]
                          }
                          together={mode === 2}
                          onOpen={t.stop}
                        />
                      </p>
                    )}
                    {mode === 2 && (
                      <a className="text-link" href={`#/tools/chords?root=${q.root % 12}&type=${q.answer}`}>
                        看 {names[q.root % 12]}
                        {['', 'm', '7'][q.answer]} 的实际按法 <ArrowRight size={14} />
                      </a>
                    )}
                  </div>
                  <div className="row result-actions">
                    {retry && (
                      <button
                        className="primary"
                        onClick={() => {
                          update({ firstTry: firstTry ?? typed, typed: [], picked: -1 })
                          if (!normal) listen()
                        }}
                      >
                        <RefreshCw size={16} />
                        本题再弹一次
                      </button>
                    )}
                    <button className={retry ? 'outline' : 'primary'} onClick={next}>
                      {last ? '查看成绩' : '下一题'}
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              )}
              {echo && (answered || firstTry) && (
                <details className="echo-history" key={String(answered)}>
                  <summary>{answered ? '查看音名与作答' : '查看首答 · 重弹不改成绩'}</summary>
                  {noteButtons}
                  {firstTry && (
                    <div className="echo-original row">
                      首答品号 · {firstTry.map((n) => n - 59).join(' → ')}
                      {!answered && (
                        <button
                          className="text-link"
                          onClick={() => {
                            t.stop()
                            showHint(false)
                            update({ typed: firstTry, picked: 0, firstTry: undefined })
                          }}
                        >
                          返回首答
                        </button>
                      )}
                    </div>
                  )}
                  {answered && (
                    <div className="echo-seq">
                      <span>{firstTry ? '重弹' : '首答'} · 2 弦品号</span>
                      {q.notes.map((n, i) => (
                        <b
                          key={i}
                          className={typed[i] === n ? 'yes' : 'no'}
                          data-active={mine && position === i}
                        >
                          {typed[i] - 59}
                        </b>
                      ))}
                    </div>
                  )}
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </>
  )
}
