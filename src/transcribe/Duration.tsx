import { useTranslation } from 'react-i18next'
import { Play } from 'lucide-react'
import { audio } from '../audio'
import { tuning } from './draft'
import type { Editor } from './useEditor'

export function Duration({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { playView, edit, echoPlayback } = editor
  const { stride, hasNotes, practicing, steps, bpm, quarters, cursor, tab, atEnd, reviewing } = editor.score
  const { current, rate, playing, stopAll } = editor.playback
  const beat = Math.floor(current / 2)
  const downbeat = tab[beat * 2]
  const offbeat = tab[beat * 2 + 1]
  return (
    <>
      {hasNotes && !echoPlayback && (stride === 2 || !practicing) && (
        <div className="tr-duration">
          <div>
            <strong>{t('beat', { beat: (beat % 4) + 1 })}</strong>
            {offbeat.length
              ? downbeat.length
                ? t('twoEighths')
                : t('offbeatOnly')
              : !downbeat.length
                ? t('wholeRest') + (playView ? '' : t('enterHint'))
                : quarters[beat]
                  ? t('fullBeat') + (playView ? t('quarter') : t('holdHint'))
                  : t('halfBeat')}
          </div>
          <div className="tr-group">
            {!practicing && !playView && !offbeat.length && downbeat.length > 0 && (
              <button
                className="tr-action"
                disabled={playing !== null}
                onClick={() => {
                  const next = quarters.slice()
                  next[beat] = !quarters[beat]
                  edit(steps, cursor, atEnd, bpm, next)
                }}
              >
                {quarters[beat] ? t('shorten') : t('extend')}
              </button>
            )}
            <button
              className="tr-action"
              disabled={playing !== null}
              title={t('compareHintLength')}
              onClick={() => {
                stopAll()
                audio.unlock()
                const notes = downbeat.length ? downbeat : offbeat.length ? offbeat : [[2, 0]]
                const length = 60 / bpm / rate
                const at = audio.now() + 0.04
                for (const [s, f] of notes) {
                  const gain = 0.8 / Math.sqrt(notes.length)
                  audio.note(tuning[s - 1] + f, at, length / 2, gain, s)
                  audio.note(tuning[s - 1] + f, at + length, length, gain, s)
                }
              }}
            >
              <Play size={13} /> {t('compareLength')}
            </button>
          </div>
        </div>
      )}
      {atEnd && !reviewing && <p className="tr-next">{practicing ? t('exerciseEnd') : t('draftEnd')}</p>}
    </>
  )
}
