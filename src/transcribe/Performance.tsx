import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Board } from '../Board'
import TabScore from '../TabScore'
import { AutoAdvance, BarPager } from './Grid'
import type { Editor } from './useEditor'

export function Performance({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { echoPlayback, record, setRecord, chooseFret } = editor
  const { reviewing, practicing, atEnd, tab, quarters, bpm, harmony } = editor.score
  const { current, playing, select } = editor.playback
  const page = Math.floor(current / 16) * 16
  const beat = Math.floor(current / 2)
  const onset = quarters[beat] ? beat * 2 : current
  const downbeat = tab[beat * 2]
  const score = useMemo(() => tab.slice(page, page + 16), [tab, page])
  const chords = useMemo(
    () => (harmony.enabled ? harmony.chords.slice(page / 8, page / 8 + 2) : undefined),
    [harmony.enabled, harmony.chords, page]
  )
  const positions = score.flat().map(([s, f]) => ({ s: s - 1, f }))
  const frets = record ? 24 : Math.max(12, ...positions.map((p) => p.f))
  return (
    <div className="tr-performance">
      {!echoPlayback && (
        <div className="tr-head">
          <BarPager editor={editor}>
            {' '}
            · {t('beat', { beat: (beat % 4) + 1 })}
            {quarters[beat]
              ? downbeat.length
                ? t('oneBeat')
                : t('restBeat')
              : current % 2
                ? t('offbeat')
                : t('downbeat')}
          </BarPager>
          {!reviewing && (
            <div className="tr-group">
              <button className="tr-switch" aria-pressed={record} onClick={() => setRecord(!record)}>
                {t('recordFretboard')}
                <i />
              </button>
              {record && <AutoAdvance editor={editor} />}
            </div>
          )}
        </div>
      )}
      <Board
        root={0}
        mode={13}
        frets={frets}
        positions={positions}
        playing={playing !== null}
        active={tab[onset].map(([s, f]) => ({
          s: s - 1,
          f,
        }))}
        follow
        onPick={({ s, f }) => {
          if (record && !reviewing && !(practicing && atEnd)) chooseFret(f, s)
        }}
      />
      <TabScore
        compact
        steps={score}
        joinedPairs={quarters.slice(page / 2, page / 2 + 8)}
        barOffset={page / 8}
        chords={chords}
        bpm={bpm}
        active={onset - page}
        onSelect={(i) => select(page + i, true)}
      />
    </div>
  )
}
