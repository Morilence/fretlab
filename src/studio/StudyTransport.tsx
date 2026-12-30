import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { LogOut, Pause, Play, Repeat2, Settings, SkipBack, Target, Volume2 } from 'lucide-react'
import { pad } from '../music'
import { Select } from '../ui'
import type { Study } from './useStudy'

const speeds = [0.5, 0.75, 1, 1.25, 1.5]
const stamp = (v: number) => Math.floor(v / 60) + ':' + pad(Math.floor(v % 60))

export function CoachTransport({ study }: { study: Study }) {
  const { t } = useTranslation('studio')
  const { finished, startCoach, go, at, len, groups, stop, follow } = study
  return (
    <div className="transport coach-transport">
      <button className="primary" onClick={finished ? startCoach : () => go(at)}>
        {finished ? <Repeat2 /> : <Volume2 />}
        {finished ? t('repeat') : t('listen')}
      </button>
      <div className="coach-progress">
        <span>
          {finished ? t('finished') : t('correct')} {finished ? len : at} / {len}
        </span>
        <div
          role="progressbar"
          aria-label={t('followProgress')}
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
        {t('exit')}
      </button>
    </div>
  )
}

export function StudyTransport({ study, onOptions }: { study: Study; onOptions: () => void }) {
  const { t } = useTranslation('studio')
  const { playing, stop, at, start, finished, go, loop, repeat, len, effectiveBpm } = study
  const { clickTrack, metronome, speed, rate, chord, startCoach } = study
  return (
    <div className="transport">
      <button
        className="master"
        aria-label={playing ? t('pause') : t('play')}
        title={t('toggle')}
        onClick={() => (playing ? stop(at) : start(finished ? 0 : at))}
      >
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <button aria-label={t('start')} title={t('start')} onClick={() => go(0, false)}>
        <SkipBack fill="currentColor" />
      </button>
      <button
        aria-label={t('loop')}
        title={t('loop')}
        aria-pressed={loop}
        onClick={() => {
          repeat(!loop)
          if (playing) start(at, !loop)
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
          aria-label={t('progress')}
          min="0"
          max={len - 1}
          value={finished ? len - 1 : at}
          onChange={(e) => go(+e.target.value, false)}
        />
      </div>
      <div className="pulse-box">
        <button
          className="pulse"
          title={t('addClick')}
          aria-label={t('click')}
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
              <i key={i} className={playing && Math.floor(at / 2) % 4 === i ? 'now' : ''} />
            ))}
          </span>
        </button>
        <button
          className="tempo-button"
          title={t('settings')}
          aria-label={t('settings') + ' · ' + effectiveBpm + ' BPM'}
          onClick={onOptions}
        >
          <Settings />
          {effectiveBpm} <small>BPM</small>
        </button>
      </div>
      <Select
        label={t('speed')}
        value={speeds.indexOf(speed)}
        options={speeds.map((speed) => (speed === 1 ? '1.0' : speed) + '×')}
        onChange={(i) => rate(speeds[i])}
      />
      {!chord && (
        <button className="coach-button" aria-label={t('coach')} title={t('coach')} onClick={startCoach}>
          <Target />
          <span>{t('coach')}</span>
        </button>
      )}
    </div>
  )
}
