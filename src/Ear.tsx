import { Fragment } from 'react'
import {
  ArrowRight,
  Check,
  ArrowUpDown,
  AudioLines,
  BookOpen,
  Layers,
  MoveHorizontal,
  Lightbulb,
  RefreshCw,
  Trophy,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { names, pitch, spell, strings } from './music'
import { useEarSession, type EarSession, games, options, fresh } from './ear/useEarSession'
import { fretDistance } from './ear/feedback'
import AnswerFeedback from './ear/AnswerFeedback'
import { EchoEntry, EchoHistory } from './ear/Echo'
import { audio } from './audio'
import TabScore from './TabScore'
import { Term } from './Theory'
import { PlayIcon } from './ui'
import { lessons } from './Courses'
import './practice.css'
import './ear.css'

export default function Ear({ lesson, echo: returnToEcho }: { lesson?: number; echo: boolean }) {
  const { t } = useTranslation('ear')
  const exercise = useEarSession(lesson, returnToEcho)
  const {
    mode,
    game,
    sessions,
    best,
    changeMode,
    session: { review, round, questions, missed, streak, complete },
    answered,
    graded,
    echo,
  } = exercise
  return (
    <>
      <div className="page-heading ear-heading">
        <h1>{t('title')}</h1>
        <div className="row">
          {lesson !== game[3] && (
            <a className="text-link" href={'#/courses/' + game[3]}>
              <BookOpen size={16} />
              {t('lesson', { number: game[3] + 1 })} · {lessons[game[3]].title}
            </a>
          )}
          <a href="#/tab?import=1" className="text-link">
            {t('importAudio')}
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
              <button key={i} aria-pressed={mode === i} onClick={() => changeMode(i)}>
                <Icon size={18} />
                {t(title)}
                {i !== mode && saved && !saved.complete ? (
                  <small>
                    {saved.review ? t('missed') : ''}
                    {saved.round}/{saved.questions.length}
                  </small>
                ) : best[i] > 0 ? (
                  <small>
                    {t('best')} {best[i]}/5
                  </small>
                ) : null}
              </button>
            )
          })}
        </div>
        <section className="ear-game" data-answered={answered && !complete}>
          <div className="row spaced ear-top">
            <span>
              {t(review ? 'reviewProgress' : 'progress', { number: round, total: questions.length })}
            </span>
            <div className="pips">
              {questions.map((_, i) => (
                <i key={i} className={missed.includes(i) ? 'missed' : i < graded ? 'fill' : ''} />
              ))}
            </div>
            <span className="row">
              <Zap size={16} fill="currentColor" />
              {t(echo ? 'firstStreak' : 'streak', { streak })}
            </span>
          </div>
          {complete ? <RoundSummary exercise={exercise} /> : <Question exercise={exercise} />}
        </section>
      </div>
    </>
  )
}

function RoundSummary({ exercise }: { exercise: EarSession }) {
  const { t } = useTranslation('ear')
  const {
    mode,
    game,
    echo,
    changeMode,
    session: { points, review, questions, corrected, missed },
    update,
  } = exercise
  return (
    <div className="congrats">
      <Trophy size={54} />
      <h2>{points === questions.length ? t('perfect') : t('complete')}</h2>
      <p>
        {t(review ? 'review' : game[0])} ·{' '}
        {t(echo ? 'firstScore' : 'score', { score: points, total: questions.length })}
        {corrected > 0 && ' · ' + t('improved', { n: corrected })}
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
            {t('reviewCount', { n: missed.length })}
          </button>
        )}
        <button className={missed.length ? 'outline' : 'primary'} onClick={() => update(fresh(mode))}>
          <RefreshCw size={16} />
          {t('newRound')}
        </button>
        <button className="outline" onClick={() => changeMode((mode + 1) % 4)}>
          {t('nextMode')}
          <ArrowRight size={15} />
        </button>
      </div>
    </div>
  )
}

function Question({ exercise }: { exercise: EarSession }) {
  const { t } = useTranslation('ear')
  const {
    mode,
    game,
    session: { firstTry, picked, typed, heard },
    answered,
    retry,
    wrong,
    q,
    correct,
    echo,
    mine,
    sounding,
    position,
    transport,
    span,
    normal,
    listen,
    slower,
    comparing,
    hint,
    showHint,
    option,
    respond,
  } = exercise
  let prompt: string = firstTry ? t('again') : t(game[1])
  if (retry) prompt = t(typed[wrong] > q.notes[wrong] ? 'tooHigh' : 'tooLow', { number: wrong + 1 })
  else if (answered && correct) prompt = firstTry ? t('retryRight') : t('right')
  else if (answered) prompt = t('compare')
  const noteButtons = answered && <AnswerNotes exercise={exercise} />
  return (
    <>
      <h2 aria-live="polite">{prompt}</h2>
      {answered && echo && (
        <div className="echo-score">
          <span>
            {mine ? t('yours') : t('original')} · {t('playTab')}
          </span>
          <TabScore
            compact
            division={1}
            steps={sounding.map((n) => [[2, n - 59]])}
            active={position}
            onSelect={(i) => {
              transport.stop()
              audio.note(sounding[i], undefined, 1, 0.86, 2)
            }}
          />
        </div>
      )}
      {!echo && noteButtons}
      {!answered && (
        <ListeningTrace count={span} position={transport.playing ? (mode === 2 ? 0 : position) : -1} />
      )}
      <div className="row listen">
        <button className={answered || heard ? 'outline' : 'primary'} onClick={() => listen()}>
          <PlayIcon active={normal} />
          {normal ? t('stop') : heard ? t('againPlay') : t('play')}
        </button>
        <button className={'outline' + (slower ? ' active' : '')} onClick={() => listen('slow')}>
          {slower ? t('stopPreview') : mode === 2 ? t('arp') : t('slow')}
        </button>
        {answered && !correct && (
          <button className={'outline' + (comparing ? ' active' : '')} onClick={() => listen('compare')}>
            <PlayIcon active={comparing} />
            {comparing ? t('stopCompare') : firstTry ? t('retryAgainst') : t('compareAgainst')}
          </button>
        )}
        {!answered && (
          <button className="hint-button" aria-expanded={hint} onClick={() => showHint(!hint)}>
            <Lightbulb size={16} />
            {hint ? t('hideHint') : t('hint')}
          </button>
        )}
      </div>
      {hint && (
        <p className="ear-hint">
          {t(game[2])}
          <Term
            topic={mode === 2 ? 'third' : mode === 1 ? 'interval' : 'semitone'}
            label={mode === 2 ? t('compareThirds') : mode === 1 ? t('hearIntervals') : t('adjacent')}
            onOpen={transport.stop}
          />
        </p>
      )}
      {echo && !answered && <EchoEntry round={exercise} />}
      {!echo && (
        <div className="ear-options">
          {options[mode].map((o, i) => (
            <button
              key={o}
              disabled={!heard}
              aria-label={
                answered
                  ? t(i === q.answer ? 'playCorrect' : i === picked ? 'playPicked' : 'playOption', {
                      option: t(o),
                    })
                  : undefined
              }
              className={answered ? (i === q.answer ? 'yes' : i === picked ? 'no' : '') : ''}
              data-active={answered && transport.playing && option === i}
              onClick={() => (answered ? listen(i) : respond(i))}
            >
              {answered && <Volume2 size={16} />}
              {t(o)}
              {answered && (i === q.answer ? <Check size={17} /> : i === picked && <X size={17} />)}
            </button>
          ))}
        </div>
      )}
      {answered && <AnswerFeedback round={exercise} />}
      {echo && (answered || firstTry) && <EchoHistory round={exercise}>{noteButtons}</EchoHistory>}
    </>
  )
}

function AnswerNotes({ exercise }: { exercise: EarSession }) {
  const { t } = useTranslation('ear')
  const { mode, q, mine, sounding, echo, transport, slower, position, option, string } = exercise
  return (
    <div className="ear-notes">
      <div>
        {sounding.map((n, i) => {
          const jump = n - sounding[i - 1]
          return (
            <Fragment key={i}>
              {i > 0 && !echo && (
                <span className="ear-step">
                  {jump === 0 ? t('unison') : (jump > 0 ? '+' : '−') + fretDistance(t, jump)}
                </span>
              )}
              <button
                data-active={transport.playing && ((mode === 2 && !slower) || position === i)}
                onClick={() => {
                  transport.stop()
                  audio.note(n, undefined, 1, 0.86, string)
                }}
              >
                <b>{pitch(n, mode === 1 || mode === 2 ? spell(q.root % 12, n - q.root) : names[n % 12])}</b>
                {t('position', { string, fret: n - strings[string - 1] })}
              </button>
            </Fragment>
          )
        })}
      </div>
      {mine ? t('yours') : option === q.answer ? t('original') : t('example')}
      {!echo && ' · ' + t(options[mode][option])} · {t('playOne')}
    </div>
  )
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
                d={`M0 56 C48 56 52 ${56 + y} 82 ${56 + y} S125 ${56 - y} 153 ${56 - y} S195 ${56 + y * 0.6} 218 ${56 + y * 0.6} S246 56 280 56`}
              />
            )
          })}
        </svg>
      ))}
    </div>
  )
}
