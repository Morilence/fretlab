import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AudioLines,
  ChevronDown,
  Drum,
  Guitar,
  Minus,
  Plus,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { PlayIcon, Select } from '../ui'
import { names } from '../music'
import type { JamSession } from './useJamSession'

const beats = [0, 1, 2, 3]
const channels = [
  { title: 'drums', Icon: Drum },
  { title: 'bass', Icon: AudioLines },
  { title: 'guitar', Icon: Guitar },
]

export default function Mixer({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const {
    playing,
    stop,
    run,
    bpm,
    record,
    changeTempo,
    plan,
    g,
    styles,
    lesson,
    preset,
    changePreset,
    changeKey,
    root,
    hasTake,
    mix,
    toggleLayer,
    countIn,
    replay,
  } = session
  const [mixOpen, setMixOpen] = useState(false)
  const stopLabel = countIn
    ? t('cancelCount')
    : record
      ? t('stopCapture')
      : replay
        ? t('stopReplay')
        : t('stopTrack')
  return (
    <section className="mixer">
      <div className="row spaced jam-settings">
        <div className="row">
          <button className="primary" onClick={() => (playing ? stop(true) : run('backing'))}>
            <PlayIcon active={playing} />
            {playing ? stopLabel : t('playTrack')}
          </button>
          <div className="tempo row">
            <button
              className="icon"
              disabled={bpm <= 45 || record}
              aria-label={t('slower')}
              onClick={() => changeTempo(bpm - 1)}
            >
              <Minus size={16} />
            </button>
            <label>
              {bpm} <small>BPM</small>
              <input
                type="range"
                aria-label={t('tempo')}
                min="45"
                max="160"
                value={bpm}
                disabled={record}
                onChange={(e) => changeTempo(+e.target.value)}
              />
            </label>
            <button
              className="icon"
              disabled={bpm >= 160 || record}
              aria-label={t('faster')}
              onClick={() => changeTempo(bpm + 1)}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
        <div className="row">
          {record ? (
            <span className="select">{t(plan ? 'lessonTrack' : g.title)}</span>
          ) : (
            <Select
              label={t('style')}
              options={styles.map((style, i) => t(lesson === 23 && i === 0 ? 'lessonTrack' : style.title))}
              value={preset}
              onChange={changePreset}
            />
          )}
          <span className="muted">{t('key')}</span>
          {record ? (
            <span className="select">{names[root]}</span>
          ) : (
            <Select
              options={names.map((name, n) =>
                [4, 8].some((size) => hasTake(n, size)) && n !== root ? name + ' · ' + t('recorded') : name
              )}
              label={t('chooseKey')}
              value={root}
              onChange={changeKey}
            />
          )}
          <button className="outline" aria-expanded={mixOpen} onClick={() => setMixOpen(!mixOpen)}>
            <SlidersHorizontal size={16} />
            {mix.every(Boolean) ? t('mix') : mix.some(Boolean) ? t('someMuted') : t('allMuted')}
            <ChevronDown size={15} />
          </button>
        </div>
      </div>
      {mixOpen && (
        <div className="row tracks">
          {channels.map(({ title, Icon }, i) => (
            <button
              key={i}
              aria-pressed={mix[i]}
              className={mix[i] ? 'outline' : 'outline off'}
              onClick={() => toggleLayer(i)}
            >
              <Icon size={16} />
              {t(title)}
              {mix[i] ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
          ))}
        </div>
      )}
      <Progression session={session} />
    </section>
  )
}

function Progression({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const { playing, chords, bar, countIn, selectChord, played, atBeat } = session
  return (
    <div className="chords" aria-label={t('progression')}>
      {chords.map((c, i) => (
        <button
          key={i}
          title={t(playing ? 'stopChord' : 'singleChord', {
            chord: c.label,
            degree: c.degree,
            notes: c.tones.join(' · '),
          })}
          aria-current={bar % 4 === i && !countIn ? 'step' : undefined}
          aria-label={t('chordBar', {
            bar: i + (bar >= 4 ? 5 : 1),
            chord: c.label,
            degree: c.degree,
            notes: c.tones.join(' '),
          })}
          className={bar % 4 === i && !countIn ? 'playing-chord' : ''}
          disabled={playing}
          onClick={() => selectChord(i)}
        >
          <strong>{c.label}</strong>
          <span className="jam-degree">{c.degree}</span>
          <span className="jam-voicing">
            {c.tones.map((name, j) => (
              <span key={j} data-sounding={bar % 4 === i && played?.tone === j}>
                {name}
              </span>
            ))}
          </span>
          <span className="jam-pulse">
            {beats.map((beat) => (
              <i
                key={beat}
                data-state={
                  playing && !countIn && bar % 4 === i
                    ? beat === atBeat % 4
                      ? 'now'
                      : beat < atBeat % 4
                        ? 'past'
                        : undefined
                    : undefined
                }
              />
            ))}
          </span>
        </button>
      ))}
    </div>
  )
}
