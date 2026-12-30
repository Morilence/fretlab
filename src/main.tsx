import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react'
import './tokens.css'
import './style.css'
import { audio, type GuitarKind } from './audio'
import { dayKey, GuitarContext, touchPractice, useSaved } from './music'
import Header, { pages } from './Header'
import { PracticeLog, usePracticeLog } from './PracticeLog'
import Lab from './Lab'
import Studio from './Studio'
import Playroom from './Playroom'
import Courses, { Lesson, lessons, nextLesson } from './Courses'
import Ear from './Ear'
import Jam from './Jam'
import Tools from './Tools'

const Transcribe = lazy(() => import('./Transcribe'))

const rooms = [
  ['', 'chords'],
  ['study', 'study'],
  ['1', 'explore'],
  ['hunt', 'hunt'],
]

function App() {
  const { t } = useTranslation()
  const [guitar, changeGuitar] = useSaved<GuitarKind>('guitar', 'acoustic')
  const [route, setRoute] = useState(location.hash)
  const [path, query] = route.split('?')
  const [, id, sub] = path.split('/')
  const params = new URLSearchParams(query)
  const from = Number(params.get('lesson') ?? -1)
  const lesson = lessons[from] ? from : undefined
  const page = pages.includes(id) ? id : 'home'
  const [completed, setCompleted] = useSaved<number[]>('done', [])
  const [last, setLast] = useSaved('last', -1)
  const [goal, setGoal] = useSaved('goal', 15)
  const [profileOpen, showProfile] = useState(false)
  const log = usePracticeLog()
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
  const current = nextLesson(last, completed)
  const minutes = Math.floor((log[dayKey()] || 0) / 60)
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
        {page === 'home' && lesson === undefined && (
          <div className="rooms row spaced">
            <div className="room-tabs" aria-label={t('rooms')}>
              {rooms.map(([key, title]) => (
                <a
                  key={key}
                  href={'#/home' + (key ? '?lab=' + key : '')}
                  aria-current={(lab || '') === key ? 'page' : undefined}
                >
                  {t(title)}
                </a>
              ))}
            </div>
            <div className="room-progress row">
              <button className="row" onClick={() => showProfile(true)} title={t('historyHelp')}>
                <span
                  style={{
                    background:
                      'conic-gradient(var(--lime) ' + Math.min(100, (minutes / goal) * 100) + '%, #414047 0)',
                  }}
                />
                {t('today', { time: minutes, goal })}
              </button>
              <a className="row" href={'#/courses/' + current} title={lessons[current].title}>
                <BookOpen size={15} />
                {completed.length === lessons.length
                  ? t('review')
                  : last >= 0
                    ? t('resume', { n: current + 1 })
                    : t('begin')}
                <ArrowRight size={14} />
              </a>
            </div>
          </div>
        )}
        {lesson !== undefined && page !== 'courses' && (
          <div className="lesson-return">
            <a href={'#/courses/' + lesson + '?practice=1'}>
              <ArrowLeft size={16} />
              {t('back', { n: lesson + 1 })}
            </a>
            <span>{lessons[lesson].title}</span>
          </div>
        )}
        {page === 'home' &&
          (lesson !== undefined || lab === '1' || lab === 'hunt' ? (
            <Lab lesson={lesson} challengeOpen={lab === 'hunt'} />
          ) : lab === 'study' ? (
            <Studio />
          ) : (
            <Playroom />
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
          <Suspense fallback={<p className="muted">{t('loading')}</p>}>
            <Transcribe lesson={lesson} echo={params.get('echo')} importing={params.get('import') === '1'} />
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
      {(page !== 'home' || lesson !== undefined) && (
        <footer className="wrap row spaced">
          <span>
            FretLab <i>/</i> {t('subtitle')}
          </span>
          <button onClick={() => showProfile(true)}>
            {t('log')} <ArrowRight size={14} />
          </button>
        </footer>
      )}
      {profileOpen && (
        <PracticeLog
          log={log}
          goal={goal}
          completed={completed.length}
          close={() => showProfile(false)}
          saveGoal={setGoal}
        />
      )}
    </GuitarContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
