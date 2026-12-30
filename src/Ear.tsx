import { useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Delete,
  Ear as EarIcon,
  Lightbulb,
  RefreshCw,
  Trophy,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import { audio } from './audio'
import TabScore from './TabScore'
import { names, pitch, scales, spell, strum, useSaved, useTransport } from './music'
import { PlayIcon, Sticker } from './ui'
import './practice.css'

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
    '从第一个音出发，试着在同一根弦上找到第二个音。两品是大二度，三品是小三度，四品是大三度，七品是纯五度。',
    6,
  ],
  [
    '猜和弦',
    '听听这是哪种和弦。',
    '先听三音。小三和弦的三音比大三和弦低一品。若听到大三和弦上还叠着小七度的紧张感，试一试属七和弦。',
    10,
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
const pool = [0, 1, 3, 5, 6, 8]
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
  const notes = mode === 3 ? Array.from({ length: 4 }, () => 59 + pool[rand(pool.length)]) : samples[answer]
  return { answer, root, samples, notes }
}

type Question = ReturnType<typeof question>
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
    complete: false,
  }
}

export default function Ear({ lesson }: { lesson?: number }) {
  const [mode, setMode] = useSaved('earMode', lesson === 6 ? 1 : 0, lesson === undefined)
  const [sessions, store] = useSaved<Record<number, ReturnType<typeof fresh>>>('earSessions', {})
  const [initial] = useState(() => games.map((_, i) => fresh(i)))
  const session = sessions[mode] ?? initial[mode]
  const { questions, review, round, points, streak, heard, picked, typed, complete, missed } = session
  const q = questions[round - 1]
  const last = round === questions.length
  const [best, saveBest] = useSaved('best', [0, 0, 0, 0])
  const [hint, showHint] = useState(false)
  const [alternate, setAlternate] = useState(false)
  const [replaying, replay] = useState(false)
  const t = useTransport()
  function update(patch: Partial<typeof session>) {
    store((prev) => ({ ...prev, [mode]: { ...(prev[mode] ?? session), ...patch } }))
  }
  const echo = mode === 3
  const answered = picked >= 0
  const correct = echo ? typed.every((n, i) => q.notes[i] === n) : picked === q.answer
  const game = games[mode]
  const reveal =
    mode === 0
      ? pitch(q.notes[0]) +
        ' → ' +
        pitch(q.notes[1]) +
        '，' +
        (q.answer === 1
          ? '两音同高。'
          : (q.answer ? '上行' : '下行') + Math.abs(q.notes[1] - q.notes[0]) + ' 个半音。')
      : mode === 1
        ? pitch(q.root) +
          ' → ' +
          pitch(q.notes[1], spell(q.root % 12, distances[q.answer])) +
          '，相隔 ' +
          distances[q.answer] +
          ' 个半音。'
        : mode === 2
          ? '从低到高是 ' +
            q.notes.map((n) => spell(q.root % 12, n - q.root)).join('、') +
            '。' +
            [
              '根音向上叠大三度，再叠小三度。',
              '根音向上叠小三度，再叠大三度。',
              '在大三和弦上加一个小七度音。',
            ][q.answer]
          : '2 弦品号为 ' + q.notes.map((n) => n - 59).join(' → ') + '。'
  function listen(notes = q.notes, slow = false) {
    replay(notes === q.notes)
    update({ heard: true })
    setAlternate(slow)
    if (mode === 2) t.start(1, slow ? 2.45 : 1.65, (_, at) => strum(notes, at, 1.55, 0.7, slow ? 0.3 : 0.028))
    else t.start(notes.length, slow ? 0.92 : 0.58, (i, at) => audio.note(notes[i], at, slow ? 0.82 : 0.52))
  }
  function respond(i: number) {
    if (answered || !heard) return
    t.stop()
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
    update({ round: round + 1, picked: -1, typed: [] })
    listen(questions[round].notes)
  }
  return (
    <>
      <div className="page-heading ear-heading">
        <h1>听音训练</h1>
        <p>每组 5 题，自动存进度。答完可重练错题。</p>
      </div>
      <div className="ear-layout">
        <div className="panel ear-menu">
          <Sticker n={0} />
          <h2>选择挑战</h2>
          {games.map(([title], i) => (
            <button key={i} onClick={() => changeMode(i)} className={mode === i ? 'chosen' : ''}>
              <span>0{i + 1}</span>
              <b>{title}</b>
              <small>
                {sessions[i] && !sessions[i].complete
                  ? (sessions[i].review ? '错题 ' : '进度 ') +
                    sessions[i].round +
                    '/' +
                    sessions[i].questions.length
                  : '最佳 ' + best[i] + '/5'}
              </small>
              <ChevronRight size={16} />
            </button>
          ))}
          <a className="text-link" href={'#/courses/' + game[3]}>
            学习相关课程
            <ArrowRight size={15} />
          </a>
        </div>
        <section className="panel ear-game">
          <div className="row spaced ear-top">
            <span>
              {review ? '错题 ' : '第 '}
              {round} / {questions.length} 题
            </span>
            <div className="pips">
              {questions.map((_, i) => (
                <i key={i} className={missed.includes(i) ? 'missed' : i < round ? 'fill' : ''} />
              ))}
            </div>
            <span className="row">
              <Zap size={16} fill="currentColor" />
              连对 {streak} 题
            </span>
          </div>
          {complete ? (
            <div className="congrats">
              <Trophy size={54} />
              <h2>{points === questions.length ? '全对！耳朵很灵。' : '完成一组训练'}</h2>
              <p>
                {review ? '错题重练' : game[0]} · 答对 {points} / {questions.length} 题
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
              <h2>{game[1]}</h2>
              <div className={'wave' + (t.playing ? ' moving' : '')}>
                {Array.from({ length: 41 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      height: 10 + Math.sqrt(1 - ((i - 20) / 20) ** 2) * (18 + 38 * Math.cos(i * 37) ** 2),
                      animationDelay: -i * 0.13 + 's',
                    }}
                  />
                ))}
              </div>
              <div className="row listen">
                <button className="primary" onClick={() => (t.playing && !alternate ? t.stop() : listen())}>
                  <PlayIcon active={t.playing && !alternate} />
                  {t.playing && !alternate ? '停止播放' : heard ? '再听一次' : '播放题目'}
                </button>
                <button
                  className={'outline' + (alternate && t.playing ? ' active' : '')}
                  onClick={() => (alternate && t.playing ? t.stop() : listen(q.notes, true))}
                >
                  {alternate && t.playing ? '停止试听' : mode === 2 ? '分解试听' : '慢速试听'}
                </button>
              </div>
              <button className="hint-button" onClick={() => showHint(!hint)}>
                <Lightbulb size={15} />
                {hint ? '收起提示' : '给我一点提示'}
              </button>
              {hint && <p className="ear-hint">{game[2]}</p>}
              {echo ? (
                <div className="echo-area">
                  <div className="echo-seq">
                    {q.notes.map((n, i) => (
                      <b className={answered ? (typed[i] === n ? 'yes' : 'no') : ''} key={i}>
                        {typed[i] ? typed[i] - 59 : '–'}
                      </b>
                    ))}
                    <button
                      className="icon"
                      aria-label="退一格"
                      disabled={answered || !typed.length}
                      onClick={() => update({ typed: typed.slice(0, -1) })}
                    >
                      <Delete size={19} />
                    </button>
                  </div>
                  <div className="echo-notes">
                    {pool.map((f) => (
                      <button
                        key={f}
                        disabled={!heard}
                        onClick={() => {
                          t.stop()
                          audio.note(59 + f)
                          if (!answered && typed.length < 4) update({ typed: [...typed, 59 + f] })
                        }}
                      >
                        <strong>{names[(59 + f) % 12]}</strong>2 弦 {f} 品
                      </button>
                    ))}
                  </div>
                  {!answered && (
                    <button className="primary" disabled={typed.length !== 4} onClick={() => respond(0)}>
                      核对答案
                    </button>
                  )}
                </div>
              ) : (
                <div className="ear-options">
                  {options[mode].map((o, i) => (
                    <button
                      key={o}
                      disabled={!heard}
                      className={answered ? (i === q.answer ? 'yes' : i === picked ? 'no' : '') : ''}
                      onClick={() => (answered ? listen(q.samples[i]) : respond(i))}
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
              {answered && echo && (
                <div className="echo-score">
                  正确旋律 · 点谱重听单音
                  <TabScore
                    compact
                    division={1}
                    steps={q.notes.map((n) => [[2, n - 59]])}
                    active={replaying ? t.pos : -1}
                    onSelect={(i) => {
                      t.stop()
                      audio.note(q.notes[i], undefined, 1, 0.86, 2)
                    }}
                  />
                </div>
              )}
              {answered && (
                <div className="result">
                  <div>
                    <h3 className={correct ? 'yes' : 'no'}>{correct ? '听对了！' : '再对比一下'}</h3>
                    <p>
                      {reveal}
                      {echo && (
                        <button className="text-link listen-mine" onClick={() => listen(typed)}>
                          <Volume2 size={15} />
                          听我的答案
                        </button>
                      )}
                      {!echo && '点击上方选项可对比试听。'}
                    </p>
                  </div>
                  <button className="primary" onClick={next}>
                    {last ? '查看成绩' : '下一题'}
                    <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
      <a className="text-link ear-related" href={'#/courses/' + game[3]}>
        学习相关课程
        <ArrowRight size={15} />
      </a>
      <a href="#/tab" className="ear-foot row">
        <EarIcon size={18} />
        想用自己的录音练耳？去扒谱工作台
        <ArrowRight size={15} />
      </a>
    </>
  )
}
