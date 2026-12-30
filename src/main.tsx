import { lazy, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Flame,
  Guitar,
  Menu,
  Upload,
  PencilLine,
  Play,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import './tokens.css'
import './style.css'
import { audio, type GuitarKind } from './audio'
import { dayKey, GuitarContext, pad, read, save, shiftDate, strings, touchPractice, useSaved } from './music'
import { Modal, PlayIcon, Sticker } from './ui'
import Lab from './Board'
import Studio from './Studio'
import cat from './rockcat.webp'
import { chapters } from './lessons'
import Courses, { Lesson, lessons, nextLesson } from './Courses'
import Ear from './Ear'
import Jam from './Jam'
import Tools from './Tools'

const Transcribe = lazy(() => import('./Transcribe'))

const pages = [
  ['home', '练习室'],
  ['courses', '课程'],
  ['ear', '听音'],
  ['jam', '即兴'],
  ['tools', '工具'],
  ['tab', '自动扒谱'],
]
const shortcuts = [
  ['听音训练', '音程、和弦与旋律', 'ear'],
  ['找音挑战', '在指板上找到目标音', 'home?lab=hunt'],
  ['即兴伴奏', '和虚拟乐队合奏', 'jam'],
  ['指板实验室', '探索音阶与级数', 'home?lab=1'],
]

function Brand() {
  return (
    <a href="#/home" className="brand" aria-label="FretLab 首页">
      <svg width="37" height="40" viewBox="0 0 40 40" fill="none" aria-hidden>
        <path d="M3 10Q6 2 23 2Q41 2 38 14Q36 26 26 36Q21 41 15 35Q1 22 3 10Z" fill="currentColor" />
        <path d="M11 15v4m6-9v15m6-12v9m6-8v3" stroke="#111" strokeWidth="3.3" strokeLinecap="round" />
      </svg>
      <strong>
        Fret<span>Lab</span>
      </strong>
    </a>
  )
}

function GuitarPicker({
  open,
  toggle,
  change,
}: {
  open: boolean
  toggle: () => void
  change: (kind: GuitarKind) => void
}) {
  const guitar = useContext(GuitarContext)
  const [drive, setDrive] = useSaved('drive', 65)
  const [sustain, setSustain] = useSaved('sustain', 5.5)
  const [preview, setPreview] = useState<AudioBufferSourceNode>()
  useEffect(() => {
    audio.setGuitar(guitar, drive / 100, sustain)
  }, [guitar, drive, sustain])

  function listen() {
    if (preview) {
      audio.release(preview)
      return
    }
    const source = audio.pluck(strings[4], 5)
    setPreview(source)
    source.addEventListener('ended', () => setPreview(undefined))
  }

  return (
    <div className="guitar-picker">
      <button className="guitar-choice row" aria-expanded={open} onClick={toggle} title="切换吉他与音色">
        {guitar === 'electric' ? <Zap /> : <Guitar />}
        {guitar === 'electric' ? '电吉他' : '钢弦木吉他'}
        <ChevronDown />
      </button>
      {open && (
        <div className="guitar-menu panel">
          <div className="seg">
            <button
              className={guitar === 'acoustic' ? 'on' : ''}
              aria-pressed={guitar === 'acoustic'}
              onClick={() => change('acoustic')}
            >
              <Guitar />
              钢弦木吉他
            </button>
            <button
              className={guitar === 'electric' ? 'on' : ''}
              aria-pressed={guitar === 'electric'}
              onClick={() => change('electric')}
            >
              <Zap />
              电吉他
            </button>
          </div>
          {guitar === 'electric' && (
            <>
              <label>
                失真
                <input
                  aria-label="失真"
                  type="range"
                  min="0"
                  max="100"
                  value={drive}
                  onChange={(e) => setDrive(e.target.valueAsNumber)}
                />
                <output>{drive}%</output>
              </label>
              <label title="自由拨弦的延音时长，播放练习时按谱面节奏收音">
                延音
                <input
                  aria-label="延音"
                  type="range"
                  min="1"
                  max="7"
                  step="0.5"
                  value={sustain}
                  onChange={(e) => setSustain(e.target.valueAsNumber)}
                />
                <output>{sustain.toFixed(1)} 秒</output>
              </label>
            </>
          )}
          <div className="row spaced">
            <span className="muted">5 弦空弦 · A2</span>
            <button className="outline" onClick={listen}>
              <PlayIcon active={!!preview} />
              {preview ? '停止' : '试听'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Header({ page, changeGuitar }: { page: string; changeGuitar: (kind: GuitarKind) => void }) {
  const [open, setOpen] = useState(false)
  const [volume, setVolume] = useSaved('volume', 0.8)
  const [audible, rememberVolume] = useSaved('audible', 0.8)
  const [popup, toggle] = useState<'volume' | 'guitar' | false>(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const dismiss = () => {
      setOpen(false)
      toggle(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    window.addEventListener('hashchange', dismiss)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('hashchange', dismiss)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    audio.setVolume(volume)
    if (volume) rememberVolume(volume)
    const set = (e: Event) => {
      if (e.target instanceof HTMLAudioElement) e.target.volume = volume
    }
    document.querySelectorAll('audio').forEach((el) => (el.volume = volume))
    document.addEventListener('play', set, true)
    return () => document.removeEventListener('play', set, true)
  }, [volume, rememberVolume])
  useEffect(() => {
    function outside(e: MouseEvent) {
      if (ref.current && !e.composedPath().includes(ref.current)) {
        toggle(false)
        setOpen(false)
      }
    }
    document.addEventListener('click', outside)
    return () => document.removeEventListener('click', outside)
  }, [])
  const Icon = !volume ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  return (
    <header>
      <div ref={ref} className="wrap heading row spaced">
        <Brand />
        <nav className={open ? 'open' : ''}>
          {pages.map(([id, title]) => (
            <a
              key={id}
              href={'#/' + id}
              className={page === id ? 'active' : ''}
              onClick={() => {
                setOpen(false)
                toggle(false)
              }}
            >
              {id === 'tab' && <Upload size={21} />} {title}
            </a>
          ))}
        </nav>
        <div className="row head-actions">
          <GuitarPicker
            open={popup === 'guitar'}
            toggle={() => {
              toggle(popup === 'guitar' ? false : 'guitar')
              setOpen(false)
            }}
            change={changeGuitar}
          />
          <button
            className="icon volume"
            aria-label="音量设置"
            onClick={() => {
              toggle(popup === 'volume' ? false : 'volume')
              setOpen(false)
            }}
          >
            <Icon size={22} />
          </button>
          {popup === 'volume' && (
            <div className="vol-box row panel">
              <button
                className="icon"
                aria-label={volume ? '静音' : '开启声音'}
                onClick={() => setVolume(volume ? 0 : audible)}
              >
                <Icon size={19} />
              </button>
              <input
                aria-label="音量"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(+e.target.value)}
              />
              <small>{Math.round(volume * 100)}%</small>
            </div>
          )}
          <button
            className="icon menu"
            aria-label="导航菜单"
            onClick={() => {
              setOpen(!open)
              toggle(false)
            }}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  )
}

type Log = Record<string, number>

function useLog() {
  const [log, update] = useState(() => read<Log>('log', {}))
  useEffect(() => {
    let active = 0
    let tick = Date.now()
    const touch = () => {
      active = Date.now()
    }
    const input = (e: Event) => {
      if (document.querySelector('dialog[open]')) return
      if (e.type === 'scroll') {
        if (location.hash.startsWith('#/courses/')) touch()
      } else if (
        e.target instanceof Element &&
        e.target.closest(
          '.ft-hit, .lesson-body button, .ear-game button, .tr-panel button, .tr-panel input, .tl-layout button, .tl-layout input, .hunt-row button, .chords button, .theory-strip button'
        )
      )
        touch()
    }
    function commit() {
      const now = Date.now()
      const listening =
        audio.sounding || Array.from(document.querySelectorAll('audio')).some((el) => !el.paused)
      if (!document.hidden && (now - active <= 10000 || listening)) {
        const day = dayKey()
        const data = read<Log>('log', {})
        data[day] = (data[day] || 0) + Math.max(0, Math.min(2, (now - tick) / 1000))
        save('log', data)
        update(data)
      }
      tick = now
    }
    const timer = window.setInterval(commit, 1000)
    document.addEventListener('click', input)
    document.addEventListener('change', input)
    window.addEventListener('practice', touch)
    window.addEventListener('scroll', input)
    return () => {
      clearInterval(timer)
      document.removeEventListener('click', input)
      document.removeEventListener('change', input)
      window.removeEventListener('practice', touch)
      window.removeEventListener('scroll', input)
    }
  }, [])
  return log
}

function getStreak(log: Log) {
  let days = 0
  let offset = log[dayKey()] >= 60 ? 0 : 1
  while (log[dayKey(shiftDate(-offset))] >= 60) {
    days++
    offset++
  }
  return days
}

function Week({ log }: { log: Log }) {
  const today = (new Date().getDay() + 6) % 7
  return (
    <div className="week">
      {[...'一二三四五六日'].map((day, i) => {
        const d = shiftDate(i - today)
        const count = Math.floor((log[dayKey(d)] || 0) / 60)
        return (
          <div key={i} title={dayKey(d) + ' · ' + count + ' 分钟'} className={i === today ? 'today' : ''}>
            <span>{day}</span>
            <b className={count ? 'done' : ''}>{count ? <Check size={15} strokeWidth={3} /> : d.getDate()}</b>
          </div>
        )
      })}
    </div>
  )
}

function Daily({ log, goal, profile }: { log: Log; goal: number; profile: () => void }) {
  const seconds = log[dayKey()] || 0
  return (
    <section className="panel daily">
      <div className="row spaced">
        <h2>今日练习</h2>
        <button className="icon" aria-label="设置每日目标" onClick={profile}>
          <PencilLine size={18} />
        </button>
      </div>
      <div className="row time-block">
        <div
          className="goal-ring"
          style={{
            background:
              'conic-gradient(var(--lime) ' + Math.min(100, (seconds / goal / 60) * 100) + '%, #36373c 0)',
          }}
        >
          <div>{seconds >= goal * 60 ? <Check size={28} /> : <Zap size={27} fill="currentColor" />}</div>
        </div>
        <div>
          <div className="time">
            <strong>{Math.floor(seconds / 60)}</strong> / {goal} 分钟
          </div>
          <div className="streak">
            <Flame size={16} fill="#ff9455" strokeWidth={1.6} /> 连续练习 <b>{getStreak(log)}</b> 天
          </div>
        </div>
      </div>
      <Week log={log} />
    </section>
  )
}

function Home({
  completed,
  last,
  goal,
  log,
  profile,
}: {
  completed: number[]
  last: number
  goal: number
  log: Log
  profile: () => void
}) {
  const current = nextLesson(last, completed)
  const item = lessons[current]
  return (
    <>
      <Studio lesson={current} />
      <div className="home">
        <div className="hero-grid">
          <section className="hero">
            <img className="cat" src={cat} alt="戴着耳机弹电吉他的黑猫" />
            <div className="hero-copy">
              <div className="chapter">
                <BookOpen size={16} strokeWidth={2.4} />第 {pad(Math.floor(current / 4) + 1)} 章<span />{' '}
                {chapters[Math.floor(current / 4)].title}
                <span />第 {current + 1} 课
              </div>
              <h2>{item.title}</h2>
              <p>{item.intro}</p>
              <div className="row hero-bottom">
                <a className="hero-cta" href={'#/courses/' + current}>
                  <Play size={15} fill="currentColor" />
                  {completed.length === lessons.length
                    ? '复习课程'
                    : completed.length || last >= 0
                      ? '继续学习'
                      : '开始学习'}
                </a>
                <span className="row">
                  <Clock3 size={16} />
                  {item.minutes} 分钟
                </span>
              </div>
            </div>
          </section>
          <Daily log={log} goal={goal} profile={profile} />
        </div>
        <section className="quick">
          <div className="row spaced">
            <h2>专项练习</h2>
            <a className="text-link" href="#/courses">
              全部课程
              <ChevronRight size={16} />
            </a>
          </div>
          <div className="quick-grid">
            {shortcuts.map(([title, sub, page], i) => (
              <a href={'#/' + page} key={title} className="panel quick-link">
                <Sticker n={i} />
                <div>
                  <h3>{title}</h3>
                  <p>{sub}</p>
                </div>
                <ArrowUpRight size={17} />
              </a>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}

function App() {
  const [guitar, changeGuitar] = useSaved<GuitarKind>('guitar', 'acoustic')
  const [route, setRoute] = useState(location.hash)
  const [path, query] = route.split('?')
  const [, id, sub] = path.split('/')
  const params = new URLSearchParams(query)
  const from = Number(params.get('lesson') ?? -1)
  const lesson = lessons[from] ? from : undefined
  const page = pages.some((p) => p[0] === id) ? id : 'home'
  const [completed, setCompleted] = useSaved<number[]>('done', [])
  const [last, setLast] = useSaved('last', -1)
  const [goal, setGoal] = useSaved('goal', 15)
  const [profileOpen, showProfile] = useState(false)
  const [draft, setDraft] = useState(goal)
  const log = useLog()
  function profile() {
    setDraft(goal)
    showProfile(true)
  }
  useEffect(() => {
    const change = () => {
      audio.stop()
      const next = location.hash
      const render = () => {
        flushSync(() => {
          showProfile(false)
          setRoute(next)
        })
        const quiz = next.endsWith('?quiz=1') && document.querySelector('.lesson .quiz')
        if (quiz) quiz.scrollIntoView({ block: 'center' })
        else window.scrollTo(0, 0)
      }
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.startViewTransition(render)
      } else render()
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const lab = params.get('lab')
  const studio = page === 'home' && lesson === undefined && !lab
  const index = page === 'courses' && sub && lessons[+sub] ? +sub : -1
  useEffect(() => {
    if (index >= 0) {
      setLast(index)
      touchPractice()
    }
  }, [index, setLast])
  return (
    <GuitarContext.Provider value={guitar}>
      <Header page={page} changeGuitar={changeGuitar} />
      <main className="wrap" key={route}>
        {page === 'home' && lab && lesson === undefined && (
          <div className="lesson-return">
            <a href="#/home">
              <ArrowLeft size={16} />
              返回练习室
            </a>
          </div>
        )}
        {lesson !== undefined && page !== 'courses' && (
          <div className="lesson-return">
            <a href={'#/courses/' + lesson}>
              <ArrowLeft size={16} />
              返回第 {lesson + 1} 课
            </a>
            <span>{lessons[lesson].title}</span>
          </div>
        )}
        {page === 'home' &&
          (studio ? (
            <Home {...{ completed, last, goal, log, profile }} />
          ) : (
            <Lab lesson={lesson} challengeOpen={lab === 'hunt'} />
          ))}
        {page === 'courses' &&
          (index < 0 ? (
            <Courses {...{ last, completed }} />
          ) : (
            <Lesson
              index={index}
              done={completed.includes(index)}
              complete={() => setCompleted((list) => (list.includes(index) ? list : [...list, index]))}
            />
          ))}
        {page === 'ear' && <Ear lesson={lesson} echo={params.get('mode') === 'echo'} />}
        {page === 'tab' && (
          <Suspense fallback={<p className="muted">正在加载扒谱台…</p>}>
            <Transcribe lesson={lesson} echo={params.get('echo')} />
          </Suspense>
        )}
        {page === 'jam' && <Jam lesson={lesson} />}
        {page === 'tools' && (
          <Tools
            tab={sub}
            lesson={lesson}
            root={Number(params.get('root') ?? -1)}
            type={Number(params.get('type') ?? -1)}
          />
        )}
      </main>
      <footer className="wrap row spaced">
        <span>
          FretLab <i>/</i> 吉他练习室
        </span>
        <button onClick={profile}>
          练习记录 <ArrowRight size={14} />
        </button>
      </footer>
      {profileOpen && (
        <Modal title="本机练习记录" close={() => showProfile(false)}>
          <div className="stats">
            <div>
              <strong>{Math.floor(Object.values(log).reduce((a, b) => a + b, 0) / 60)}</strong>
              <small>累计分钟</small>
            </div>
            <div>
              <strong>
                {completed.length}
                <small> / 24</small>
              </strong>
              <small>完成课程</small>
            </div>
            <div>
              <strong>{getStreak(log)}</strong>
              <small>连续天数</small>
            </div>
          </div>
          <Week log={log} />
          <h3 className="row">
            <SlidersHorizontal size={18} /> 每日练习目标
          </h3>
          <div className="seg goal-options">
            {[5, 10, 15, 20, 30, 45, 60].map((v) => (
              <button key={v} className={v === draft ? 'on' : ''} onClick={() => setDraft(v)}>
                {v}
              </button>
            ))}
          </div>
          <p className="muted">
            今天已练习 {Math.floor((log[dayKey()] || 0) / 60)} 分 {Math.floor((log[dayKey()] || 0) % 60)}{' '}
            秒，目标 {draft} 分钟。每天满 1
            分钟点亮日历。统计本页前台学习与播放时长，包含读课、听音和跟弹。停止播放且无练习操作 10
            秒后暂停计时。
          </p>
          <button
            className="primary"
            onClick={() => {
              setGoal(draft)
              showProfile(false)
            }}
          >
            <Check size={17} />
            保存目标
          </button>
        </Modal>
      )}
    </GuitarContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
