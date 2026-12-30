import { useTranslation } from 'react-i18next'
import { Check, LockKeyhole, Minus, Play, Plus, Repeat, Square, Trash2, Undo2 } from 'lucide-react'
import { Term } from '../Theory'
import { Select } from '../ui'
import { rates } from './draft'
import type { Editor } from './useEditor'

export function Speed({
  audio = false,
  rate,
  changeRate,
}: {
  audio?: boolean
  rate: number
  changeRate: (rate: number) => void
}) {
  const { t } = useTranslation('tab')
  return (
    <Select
      value={rates.indexOf(rate)}
      options={rates.map((n) => n + '×')}
      label={t(audio ? 'audioSpeed' : 'playbackSpeed')}
      onChange={(i) => changeRate(rates[i])}
    />
  )
}

function PlaybackControls({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { echoPlayback } = editor
  const { hasNotes, reviewing, origin, timing, steps, practicing, bpm, exercise, setDraft, draft } =
    editor.score
  const { rate, changeRate, hasSound, bar, loopBar, setLoopBar, playing, playTab, stopAll } = editor.playback
  const { phrasing, setPhrasing } = editor.playback
  return (
    <div className="tr-group">
      {hasNotes && (
        <>
          <button
            className="tr-action tr-primary"
            onClick={playTab}
            disabled={!hasSound}
            title={hasSound ? '' : t('emptyBar')}
          >
            {playing === null ? (
              <>
                <Play size={15} fill="currentColor" />
                {loopBar
                  ? t('loopNumber', { bar: bar + 1 })
                  : reviewing
                    ? t('playPreview')
                    : origin || timing
                      ? t('playHere')
                      : steps.length > 8
                        ? t('playAll')
                        : t('listen')}
              </>
            ) : (
              <>
                <Square size={13} fill="currentColor" />
                {loopBar ? t('stopLoop') : t('stop')}
              </>
            )}
          </button>
          <button
            className="tr-action"
            onClick={() => setLoopBar(!loopBar)}
            aria-pressed={loopBar}
            disabled={playing !== null}
          >
            <Repeat size={15} /> {loopBar ? t('cancelLoop') : t('loopBar')}
          </button>
          {timing && (
            <button
              className="tr-switch"
              title={t('phrasingHint')}
              aria-pressed={phrasing}
              disabled={playing !== null}
              onClick={() => setPhrasing(!phrasing)}
            >
              {t('phrasing')}
              <i />
            </button>
          )}
        </>
      )}
      {!echoPlayback && (!reviewing || practicing) && (
        <>
          <Term
            topic="tempo"
            label={t('tempo')}
            onOpen={stopAll}
            detail={t('tempoHint', { bpm, time: (30 / bpm).toFixed(2) })}
          />
          {reviewing && practicing ? (
            <span className="tr-locked">
              <LockKeyhole size={13} /> {bpm} BPM
            </span>
          ) : (
            <div className="tr-bpm">
              <button
                disabled={playing !== null || bpm === 40}
                onClick={() => setDraft({ ...draft, bpm: Math.max(40, bpm - (exercise ? 1 : 5)) })}
                aria-label={t('slower')}
              >
                <Minus size={15} />
              </button>
              <span>{bpm} BPM</span>
              <button
                disabled={playing !== null || bpm === 200}
                onClick={() => setDraft({ ...draft, bpm: Math.min(200, bpm + (exercise ? 1 : 5)) })}
                aria-label={t('faster')}
              >
                <Plus size={15} />
              </button>
            </div>
          )}
        </>
      )}
      <Speed rate={rate} changeRate={changeRate} />
    </div>
  )
}

export function Toolbar({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const {
    echoPlayback,
    setShortcut,
    changeSource,
    showSource,
    source,
    setOverwrite,
    savePreview,
    playView,
    record,
    undo,
    confirmClear,
    setConfirmClear,
  } = editor
  const { reviewing, practicing, hasNotes, dirty, history } = editor.score
  const { stopAll, playing } = editor.playback
  return (
    <div className="tr-toolbar">
      <PlaybackControls editor={editor} />
      {!echoPlayback && <div ref={setShortcut} className="tr-shortcuts" />}
      {reviewing ? (
        <div className="tr-group">
          <button
            className="tr-action"
            onClick={() =>
              changeSource(() => {
                showSource(true)
                source.current
                  ?.querySelector('.tr-analyze')
                  ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
              })
            }
          >
            {t('discard')}
          </button>
          <button
            className="tr-action tr-primary"
            disabled={!hasNotes}
            onClick={() => {
              if (dirty) {
                stopAll()
                setOverwrite(true)
              } else savePreview()
            }}
          >
            <Check size={16} />
            {practicing ? t('savePractice') : t('saveDraft')}
          </button>
        </div>
      ) : history.length || (dirty && (!playView || record)) ? (
        <div className="tr-group">
          <button className="tr-action" onClick={undo} disabled={!history.length || playing !== null}>
            <Undo2 size={15} /> {t('undo')}
          </button>
          {dirty && (!playView || record) && (
            <button
              className="tr-action"
              disabled={!dirty || playing !== null}
              onClick={() => setConfirmClear(!confirmClear)}
            >
              <Trash2 size={15} /> {t('clear')}
            </button>
          )}
        </div>
      ) : null}
    </div>
  )
}
