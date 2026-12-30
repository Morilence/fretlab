import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  BadgeCheck,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Headphones,
  Repeat,
  Volume2,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { audio } from './audio'
import { Board, type Spot } from './Board'
import { chapters } from './lessons'
import { pad, pitch, strings, strumDelay, useSaved, useTransport } from './music'
import TabScore from './TabScore'
import { PlayIcon } from './ui'
import './courses.css'

export const lessons = chapters.flatMap((c) => c.lessons)

export function nextLesson(last: number, completed: number[]) {
  for (let i = 0; i < lessons.length; i++) {
    const index = (Math.max(0, last) + i) % lessons.length
    if (!completed.includes(index)) return index
  }
  return 0
}

const practiceLinks = [
  { lessons: [0, 1, 2, 3, 7, 12, 13], label: '指板实验室', route: 'home' },
  { lessons: [4, 5, 22], label: '节拍器', route: 'tools/metro' },
  { lessons: [6], label: '音程听辨', route: 'ear' },
  { lessons: [8, 9, 10, 11], label: '和弦字典', route: 'tools/chords' },
  { lessons: [14, 15, 20, 21, 23], label: '即兴伴奏', route: 'jam' },
  { lessons: [16, 17, 18, 19], label: '扒谱工作台', route: 'tab' },
]

export default function Courses({ completed, last }: { completed: number[]; last: number }) {
  const allDone = completed.length === lessons.length
  const current = nextLesson(last, completed)
  const [selected, select] = useState(Math.floor(current / 4))
  const chapter = chapters[selected]
  return (
    <div className="course-map">
      <div className="row spaced page-heading">
        <h1>学习路线</h1>
        <a className="primary" href={'#/courses/' + current}>
          {allDone
            ? '从头复习'
            : completed.length || last >= 0
              ? `继续学习 · 第 ${current + 1} 课`
              : '开始学习'}
          <ArrowRight size={17} />
        </a>
      </div>
      <div className="course-count row">
        <b>课程进度</b>
        <span>
          <i style={{ width: (completed.length / lessons.length) * 100 + '%' }} />
        </span>
        {completed.length} / {lessons.length}
      </div>
      <div className="chapters">
        <div className="panel chapter-list">
          {chapters.map((c, i) => (
            <button className="row" key={c.title} aria-pressed={i === selected} onClick={() => select(i)}>
              <span>{pad(i + 1)}</span>
              <b>{c.title}</b>
              <small>
                第 {i * 4 + 1}–{i * 4 + 4} 课
              </small>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        <section className="panel unit" data-chapter={selected + 1}>
          <div className="row">
            <strong>{pad(selected + 1)}</strong>
            <div>
              <h2>{chapter.title}</h2>
              <p>{chapter.intro}</p>
            </div>
          </div>
          {chapter.lessons.map((l, k) => {
            const id = 4 * selected + k
            return (
              <a
                className={'lesson-link' + (id === current && !allDone ? ' current' : '')}
                href={'#/courses/' + id}
                key={id}
              >
                <b>{pad(id + 1)}</b>
                <span>{l.title}</span>
                {completed.includes(id) && <BadgeCheck size={20} color="var(--lime)" aria-label="已完成" />}
                <small>{l.minutes} 分钟</small>
                <ChevronRight size={16} />
              </a>
            )
          })}
        </section>
      </div>
    </div>
  )
}

// Indices refer to the existing TAB, so the listening prompts use the same
// fingerings and cursor as the full lesson. Keep rests in rhythmic examples.
const contrasts: [number[], string][] = [
  [[0, 5], '两条 E 弦，同名却相隔两个八度。'],
  [[0, 1, 0, 2], '从 E 出发，先走一品，再走两品。'],
  [[0, 1, 2, 3], '每对音都换了弦，音高有变吗？'],
  [[0, 1, 2], '三个 G，每次都升高一个八度。'],
  [[0, 1, 2, 3], '脚踩两拍，第二拍多拨一次。'],
  [[2, 3, 4, 5], '数「2 和 3 和」，第三拍的正拍别再拨。'],
  [[0, 1, 2, 3], '从 C 到 E♭，再从 C 到 E。差一品，听感变了吗？'],
  [[2, 5], '两指一起挪两品，五度的距离保持不变。'],
  [[2, 6, 3, 7], '先听 F♯ 降到 F，再听 D 变成 Dm。'],
  [[1, 3, 5], '上方仍是 C 和弦，留意最低音 C、E、G。'],
  [[0, 3, 4, 7], '只听 I、IV、V、I，哪个最像落点？'],
  [[0, 1, 5, 6], 'B 上行到 C，F 下行到 E。再听 G7 到 C。'],
  [[2, 3, 6, 7], 'E 到 F，B 到 C，各走一品。'],
  [[0, 1, 4, 5], '先听 E 到 C，再听 B 到 G，都是 3 到 1。'],
  [[0, 1, 2, 0], '只用 A、C、D 三个音，最后回到 A。'],
  [[0, 1, 2, 3, 4, 5, 6, 7], '同样的 G、E、D，先停在 C，再停在 A。'],
  [[0, 1, 2, 3, 4, 5, 6, 7], '先用手拍出四拍，只在拨弦时开口数。'],
  [[1, 2, 3, 4], 'D 重复一次，跳到 F，再往回走一品。'],
  [[0, 3, 4, 7], '先听最低音 A 和 D 各自怎么带出和弦。'],
  [[0, 4, 0, 4], '在每小节开头，同时听低音和上方旋律。'],
  [[2, 3, 6, 7], '比较两句的最后一个音，哪一句像在回答？'],
  [[0, 4, 6], '先听 Am 的 C，再听 Dm 的 D 和 F。'],
  [[2, 6], '只听尾音 E 和 A，再拿起吉他加上揉弦。'],
  [[0, 2, 4, 6], '每次换和弦时，单独听低音和旋律落点。'],
]

function Demo({ index }: { index: number }) {
  const { steps, bpm, caption } = lessons[index].demo
  const t = useTransport()
  const [speed, setSpeed] = useSaved('lesson.' + index + '.speed', 1)
  const [blind, setBlind] = useState(index >= 16 && index < 20)
  const [loop, setLoop] = useSaved('lesson.' + index + '.loop', false)
  const [focus, setFocus] = useState(-1)
  const [pressed, setPressed] = useState<Spot>()
  const [excerpt, isolate] = useState(false)
  const [sequence, cue] = contrasts[index]
  const position = t.playing ? (excerpt ? sequence[t.pos] : t.pos) : focus
  const active = index === 21 && position === 7 ? 6 : position
  // Lesson tempos count slots. The metronome marking in TAB counts quarter notes.
  const division = index === 4 || index === 5 || index === 16 ? 2 : index === 23 ? 0.5 : 1
  const fingerings = steps.map((group) => group.map(([s, f]) => ({ s: s - 1, f })))
  const positions = fingerings.flat()
  const sounding = pressed ? [pressed] : (fingerings[active] ?? [])
  function pick(i: number, at: number, rate: number) {
    for (const [voice, [s, f]] of steps[i].entries()) {
      // The syncopation sustains across beat three. The tonal-center example keeps a pedal note.
      const sustain = (index === 5 && i === 3) || (index === 21 && i === 6)
      const slots = sustain ? 2 : index === 15 && i % 4 === 0 && s === 5 ? 3 : 1
      const delay = index === 18 ? (voice * strumDelay) / rate : 0
      audio.note(strings[s - 1] + f, at + delay, Math.min(3.8, (slots * 60) / bpm / rate - delay), 0.78, s)
    }
  }

  function play(rate: number, repeat: boolean) {
    setPressed(undefined)
    setFocus(-1)
    isolate(false)
    t.start(steps.length, 60 / bpm / rate, (i, at) => pick(i, at, rate), repeat)
  }
  return (
    <div className="demo">
      <div className="row spaced">
        <h2 className="row">
          <Headphones size={20} color="var(--lime)" />
          听一听，跟着弹
        </h2>
        {!blind && (
          <button
            className="text-link lesson-listen"
            title={cue}
            onClick={() => {
              if (t.playing && excerpt) return t.stop()
              setPressed(undefined)
              setFocus(-1)
              isolate(true)
              t.start(sequence.length, 60 / bpm / speed, (i, at) => pick(sequence[i], at, speed))
            }}
          >
            <PlayIcon size={12} active={t.playing && excerpt} />
            {t.playing && excerpt ? '停止' : '听重点'}
          </button>
        )}
        <button
          className="text-link"
          onClick={() => {
            if (t.playing && excerpt) t.stop()
            setBlind(!blind)
          }}
        >
          {blind ? <Eye size={16} /> : <EyeOff size={16} />}
          {blind ? '显示谱面' : '隐藏谱面'}
        </button>
      </div>
      <p>{!blind && excerpt && t.playing ? cue : caption}</p>
      <div className="lesson-demo">
        {blind ? (
          <div className="blind">
            <EyeOff size={19} /> 先用耳朵找一找
          </div>
        ) : (
          <>
            <Board
              root={0}
              mode={13}
              positions={positions}
              frets={Math.max(8, ...positions.map((p) => p.f))}
              active={sounding}
              playing={t.playing}
              follow
              onPick={(spot) => {
                if (t.playing) t.stop()
                setPressed(spot)
                setFocus(fingerings.findIndex((group) => group.some((p) => p.s === spot.s && p.f === spot.f)))
              }}
            />
            <TabScore
              compact
              steps={steps}
              active={active}
              division={division}
              joinedPairs={index === 21 ? [false, false, false, true] : undefined}
              bpm={+((bpm * speed) / division).toFixed(2)}
              beats={index === 7 ? 3 : 4}
              onSelect={(i) => {
                t.stop()
                setPressed(undefined)
                setFocus(i)
                pick(i, audio.now() + 0.035, speed)
              }}
            />
          </>
        )}
      </div>
      {!blind && (
        <div className="demo-info">
          {active >= 0 || pressed
            ? sounding
                .map(({ s, f }) => s + 1 + ' 弦 ' + f + ' 品 ' + pitch(strings[s] + f))
                .join('   ·   ') || (index === 5 && active === 4 ? '保持上一拍的和弦' : '本格不拨弦')
            : '点琴弦或谱面试听'}
        </div>
      )}
      <div className="row demo-actions">
        <button className="primary" onClick={() => (t.playing && !excerpt ? t.stop() : play(speed, loop))}>
          <PlayIcon active={t.playing && !excerpt} />
          {t.playing && !excerpt ? '停止示范' : '播放示范'}
        </button>
        <button
          className={'outline' + (loop ? ' active' : '')}
          aria-pressed={loop}
          onClick={() => {
            if (t.playing && !excerpt) play(speed, !loop)
            setLoop(!loop)
          }}
        >
          <Repeat size={16} />
          循环
        </button>
        <div className="seg">
          {[0.5, 0.75, 1].map((v) => (
            <button
              className={v === speed ? 'on' : ''}
              key={v}
              onClick={() => {
                if (v === speed) return
                if (t.playing) {
                  if (excerpt) t.stop()
                  else play(v, loop)
                }
                setSpeed(v)
              }}
            >
              {v}×
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function Lesson({ index, done, complete }: { index: number; done: boolean; complete: () => void }) {
  const l = lessons[index]
  const ci = Math.floor(index / 4)
  const [picked, setPicked] = useState(-1)
  const [showChecks, toggleChecks] = useState(false)
  const [checks, update] = useSaved<number[]>('lesson.' + index + '.checks', [])
  const { label, route } = practiceLinks.find((item) => item.lessons.includes(index))!
  const demo = useRef<HTMLElement>(null)
  const correct = picked === l.quiz.answer
  return (
    <div className="lesson">
      <div className="row spaced crumb">
        <a className="text-link" href="#/courses">
          <ArrowLeft size={16} />
          学习路线
        </a>
        <span>
          第 {pad(ci + 1)} 章 · {chapters[ci].title}
        </span>
      </div>
      <div className="lesson-body">
        <article>
          <div className="lesson-intro">
            <div className="row">
              <b>
                LESSON {pad(index + 1)} / {lessons.length}
              </b>
              <Clock3 size={15} /> {l.minutes} 分钟{' '}
              {done && (
                <strong className="row">
                  <BadgeCheck size={17} /> 已完成
                </strong>
              )}
            </div>
            <h1>{l.title}</h1>
            <p>{l.intro}</p>
            <button
              className="lesson-jump text-link"
              onClick={() => demo.current?.scrollIntoView({ block: 'start' })}
            >
              <Headphones size={16} />
              {ci === 4 ? '先听示范，再揭开谱面' : '跳到六线谱，听示范跟弹'}
              <ArrowDown size={15} />
            </button>
          </div>
          {l.blocks.map((b, i) => (
            <details key={i} className="explain" open={i === 0}>
              <summary className="row spaced">
                <h2>{b.title}</h2>
                <ChevronDown size={18} />
              </summary>
              <p>{b.text}</p>
            </details>
          ))}
          <details className="panel quiz" open={location.hash.endsWith('?quiz=1')}>
            <summary className="row quiz-label">
              <h3>课后小测</h3>
              {done ? (
                <span className="row">
                  <BadgeCheck size={16} /> 已完成
                </span>
              ) : (
                <small>答对即完成本课</small>
              )}
              <ChevronDown size={18} />
            </summary>
            <p>{l.quiz.q}</p>
            {l.quiz.options.map((option, i) => (
              <button
                className={'answer' + (picked === i ? (correct ? ' yes' : ' no') : '')}
                key={i}
                onClick={() => {
                  setPicked(i)
                  if (i === l.quiz.answer) complete()
                }}
              >
                <b>{'ABC'[i]}</b>
                {option}
              </button>
            ))}
            {picked >= 0 && (
              <p className={'feedback' + (correct ? '' : ' wrong')}>
                <b>{correct ? '答对了！' : '再试一次。'}</b>
                {correct ? l.quiz.why : l.quiz.hint}
              </p>
            )}
          </details>
          <div className="row spaced lesson-nav">
            {index > 0 && (
              <a className="text-link" href={'#/courses/' + (index - 1)}>
                <ArrowLeft size={15} /> 上一课
              </a>
            )}
            <a
              className={done ? 'primary' : 'secondary'}
              href={index === lessons.length - 1 ? '#/courses' : '#/courses/' + (index + 1)}
            >
              {index === lessons.length - 1 ? '回到学习路线' : done ? '下一课' : '先看下一课'}
              <ArrowRight size={16} />
            </a>
          </div>
        </article>
        <aside ref={demo} className="panel">
          <Demo index={index} />
          <div className="row spaced lesson-practice">
            <button className="row" aria-expanded={showChecks} onClick={() => toggleChecks(!showChecks)}>
              练习清单
              <span className={checks.length === l.practice.length ? 'complete' : ''}>
                {checks.length} / {l.practice.length}
              </span>
              <ChevronDown size={17} />
            </button>
            <a className="outline" href={'#/' + route + '?lesson=' + index}>
              <Volume2 size={16} />
              {label}
              <ArrowRight size={16} />
            </a>
          </div>
          {showChecks && (
            <div className="checklist">
              {l.practice.map((p, i) => (
                <button
                  key={i}
                  aria-pressed={checks.includes(i)}
                  className={checks.includes(i) ? 'checked' : ''}
                  onClick={() => update(checks.includes(i) ? checks.filter((c) => c !== i) : [...checks, i])}
                >
                  <span>{checks.includes(i) && <Check size={15} />}</span>
                  {p}
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
