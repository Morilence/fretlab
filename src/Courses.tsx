import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  BadgeCheck,
  Check,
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
import { pad, pitch, strings, useSaved, useTransport } from './music'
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
  return (
    <div className="course-map">
      <div className="row spaced page-heading">
        <div>
          <h1>学习路线</h1>
          <p>从六线谱到自己的第一段独奏。可以按顺序练，也可以跳到感兴趣的一课。</p>
        </div>
        <a className="primary" href={'#/courses/' + current}>
          {allDone ? '从头复习' : completed.length || last >= 0 ? '继续学习' : '开始学习'}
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
        {chapters.map((c, i) => (
          <section className="panel unit" key={i}>
            <div className="row">
              <strong>{pad(i + 1)}</strong>
              <div>
                <h2>{c.title}</h2>
                <p>{c.intro}</p>
              </div>
            </div>
            {c.lessons.map((l, k) => {
              const id = 4 * i + k
              return (
                <a
                  className={'lesson-link' + (id === current && !allDone ? ' current' : '')}
                  href={'#/courses/' + id}
                  key={id}
                >
                  {completed.includes(id) ? (
                    <BadgeCheck size={21} color="var(--lime)" />
                  ) : (
                    <b>{pad(id + 1)}</b>
                  )}
                  <span>{l.title}</span>
                  <small>{l.minutes} 分钟</small>
                  <ChevronRight size={16} />
                </a>
              )
            })}
          </section>
        ))}
      </div>
    </div>
  )
}

function Demo({ index }: { index: number }) {
  const { steps, bpm, caption } = lessons[index].demo
  const t = useTransport()
  const [speed, setSpeed] = useSaved('lesson.' + index + '.speed', 1)
  const [blind, setBlind] = useState(index >= 16 && index < 20)
  const [loop, setLoop] = useSaved('lesson.' + index + '.loop', false)
  const [focus, setFocus] = useState(-1)
  const [pressed, setPressed] = useState<Spot>()
  const active = t.playing ? t.pos : focus
  // Lesson tempos count slots. The metronome marking in TAB counts quarter notes.
  const division = index === 4 || index === 5 || index === 16 ? 2 : index === 23 ? 0.5 : 1
  const fingerings = steps.map((group) => group.map(([s, f]) => ({ s: s - 1, f })))
  const positions = fingerings.flat()
  const sounding = pressed ? [pressed] : (fingerings[active] ?? [])
  function pick(i: number, at: number, rate: number) {
    for (const [s, f] of steps[i]) {
      // The syncopation sustains across beat three. The tonal-center example keeps a pedal note.
      const sustain = (index === 5 && i === 3) || (index === 21 && i === 6)
      const slots = sustain ? 2 : index === 15 && i % 4 === 0 && s === 5 ? 3 : 1
      audio.note(strings[s - 1] + f, at, Math.min(3.8, (slots * 60) / bpm / rate), 0.78, s)
    }
  }

  function play(rate: number, repeat: boolean) {
    setPressed(undefined)
    setFocus(-1)
    t.start(steps.length, 60 / bpm / rate, (i, at) => pick(i, at, rate), repeat)
  }
  return (
    <div className="demo">
      <div className="row spaced">
        <h2 className="row">
          <Headphones size={20} color="var(--lime)" />
          听一听，跟着弹
        </h2>
        <button className="text-link" onClick={() => setBlind(!blind)}>
          {blind ? <Eye size={16} /> : <EyeOff size={16} />}
          {blind ? '显示谱面' : '隐藏谱面'}
        </button>
      </div>
      <p>{caption}</p>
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
              bpm={bpm / division}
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
      <div className="demo-info">
        {blind
          ? '可以反复听，准备好再揭晓'
          : active >= 0 || pressed
            ? sounding
                .map(({ s, f }) => s + 1 + ' 弦 ' + f + ' 品 ' + pitch(strings[s] + f))
                .join('   ·   ') || (index === 5 && active === 4 ? '保持上一拍的和弦' : '本格不拨弦')
            : '点谱面试听并对照指位，或直接拨动上方琴弦'}
      </div>
      <div className="row demo-actions">
        <button className="primary" onClick={() => (t.playing ? t.stop() : play(speed, loop))}>
          <PlayIcon active={t.playing} />
          {t.playing ? '停止示范' : '播放示范'}
        </button>
        <button
          className={'outline' + (loop ? ' active' : '')}
          aria-pressed={loop}
          onClick={() => {
            if (t.playing) play(speed, !loop)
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
                if (t.playing) play(v, loop)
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
            <div key={i} className="explain">
              <h2>{b.title}</h2>
              <p>{b.text}</p>
            </div>
          ))}
        </article>
        <aside ref={demo} className="panel">
          <Demo index={index} />
          <div className="checklist">
            <div className="row spaced">
              <h3>拿起吉他试试</h3>
              <small className={checks.length === l.practice.length ? 'complete' : ''}>
                已练 {checks.length} / {l.practice.length}
              </small>
            </div>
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
            <a className="text-link" href={'#/' + route + '?lesson=' + index}>
              <Volume2 size={15} />
              {label}
              <ArrowRight size={15} />
            </a>
          </div>
        </aside>
        <section className="panel quiz">
          <div className="row spaced quiz-label">
            <h3>课后小测</h3>
            {done ? (
              <span className="row">
                <BadgeCheck size={16} /> 本课已完成
              </span>
            ) : (
              <small>答对后自动完成本课</small>
            )}
          </div>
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
        </section>
      </div>
    </div>
  )
}
