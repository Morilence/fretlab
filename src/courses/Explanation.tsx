import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, BookOpen, Volume2 } from 'lucide-react'
import { audio } from '../audio'
import { degrees, names, spell, strum, useTransport } from '../music'
import { Modal, PlayIcon } from '../ui'
import { topics, type TermProps } from './theoryTopics'

export function Explanation({
  topic,
  root = 0,
  tonic = names[root],
  detail,
  pitches,
  together,
  spelling,
  close,
}: TermProps & { close: () => void }) {
  const { lesson, notes: example } = topics[topic]
  const { t } = useTranslation('theory')
  const playback = useTransport()
  const tuning = topic === 'tuning'
  const notes = pitches ?? example.map((n) => n + (tuning ? 40 : 48 + root))
  const rhythm = !notes.length
  const subdivided = topic === 'subdivision'
  const [fast, setFast] = useState(false)
  const chord =
    together ?? (notes.length >= 3 && ['triad', 'seventh', 'chordTone', 'diminished'].includes(topic))
  const count = rhythm ? (subdivided ? 8 : 4) : notes.length
  const seconds = rhythm ? ((fast ? 0.5 : 1) * 4) / count : 0.52
  function play(i: number, time: number) {
    if (rhythm) {
      const offbeat = subdivided && i % 2 === 1
      audio.drum(i === 0 ? 'accent' : offbeat ? 'hat' : 'click', time, offbeat ? 0.36 : 0.8)
    } else audio.note(notes[i], time, 0.58)
  }
  return (
    <Modal title={t(topic + 'Title')} close={close}>
      <div className="theory-lesson">
        {detail && <p className="theory-now">{detail}</p>}
        <p>{t(topic + 'Text')}</p>
        <div className="theory-demo">
          <div className="row spaced">
            <strong>
              {rhythm ? t('countAccent') : tuning ? t('lowToHigh') : pitches ? t('listenGroup') : t('tryIt')}
            </strong>
            <small>{rhythm ? (fast ? '120' : '60') + ' BPM' : tuning ? t('tuningTitle') : t('single')}</small>
          </div>
          <div className="theory-pitches">
            {Array.from({ length: count }, (_, i) => {
              const step = (notes[i] - root + 12) % 12
              return (
                <button
                  key={i}
                  className={playback.pos === i ? 'sounding' : ''}
                  onClick={() => {
                    playback.stop()
                    play(i, audio.now() + 0.02)
                  }}
                >
                  <b>
                    {rhythm
                      ? subdivided
                        ? i % 2
                          ? t('and')
                          : i / 2 + 1
                        : i + 1
                      : tuning
                        ? names[notes[i] % 12]
                        : (spelling?.[step] ?? spell(root, step, tonic))}
                  </b>
                  {!rhythm && <small>{tuning ? t('string', { number: 6 - i }) : degrees[step]}</small>}
                </button>
              )
            })}
          </div>
          <div className="row">
            <button
              className="primary"
              onClick={() =>
                playback.playing
                  ? playback.stop()
                  : playback.start(count * (rhythm ? 2 : 1), seconds, (i, time) => play(i % count, time))
              }
            >
              <PlayIcon active={playback.playing} />
              {playback.playing ? t('stop') : rhythm ? t('listenBars') : t('sequence')}
            </button>
            {rhythm ? (
              <button
                className="outline"
                onClick={() => {
                  playback.stop()
                  setFast(!fast)
                }}
              >
                {t('switchTempo', { bpm: fast ? 60 : 120 })}
              </button>
            ) : (
              chord && (
                <button
                  className="outline"
                  onClick={() => {
                    playback.stop()
                    strum(notes)
                  }}
                >
                  <Volume2 size={16} />
                  {t('together')}
                </button>
              )
            )}
          </div>
        </div>
        <a className="text-link row" href={'#/courses/' + lesson} onClick={close}>
          <BookOpen size={16} />
          {t('practice', { number: lesson + 1 })}
          <ArrowUpRight size={15} />
        </a>
      </div>
    </Modal>
  )
}
