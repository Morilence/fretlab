import { useTranslation } from 'react-i18next'
import { Undo2, Download, Trash2 } from 'lucide-react'
import { Modal } from '../ui'
import TabScore from '../TabScore'
import type { JamSession } from './useJamSession'
import { exportSolo, noteCount } from './soloTab'

export default function Solo({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const {
    steps,
    take,
    undo,
    restore,
    takeTitle,
    bars,
    bpm,
    chords,
    stop,
    setConfirm,
    playing,
    bar,
    goToTick,
    currentTick,
    chord,
    playGrid,
    confirm,
    confirmChange,
  } = session
  return (
    <>
      {steps.length > 0 && (
        <section className="panel jam-score">
          <div className="row spaced">
            <h2>
              {t('solo')} · {noteCount(t, take.length)}
            </h2>
            <div className="row jam-actions">
              {undo?.length ? (
                <button className="text-link" onClick={restore}>
                  <Undo2 size={15} />
                  {t('undoRedo')}
                </button>
              ) : null}
              <button
                className="text-link"
                onClick={() =>
                  exportSolo(
                    t,
                    takeTitle,
                    take,
                    bars,
                    bpm,
                    chords.map((c) => c.label)
                  )
                }
              >
                <Download size={15} />
                {t('export')}
              </button>
              <button
                className="text-link"
                onClick={() => {
                  stop()
                  setConfirm('delete')
                }}
              >
                <Trash2 size={15} />
                {t('remove')}
              </button>
            </div>
          </div>
          <div className="row spaced">
            <div className="row jam-bar-nav">
              <span className="muted">{playing ? t('stopView') : t('jump')}</span>
              {Array.from({ length: bars }, (_, i) => (
                <button
                  key={i}
                  aria-label={t(playing ? 'stopToShow' : 'showBar', { bar: i + 1 })}
                  aria-current={bar === i}
                  className={take.some((n) => Math.floor(n.tick / 24) === i) ? 'filled' : ''}
                  onClick={() => goToTick(i * 24)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <span className="muted">{t('tabHint')}</span>
          </div>
          <TabScore
            compact
            steps={steps.slice(bar * 24, (bar + 1) * 24)}
            barOffset={bar}
            active={currentTick < 0 ? -1 : currentTick % 24}
            division={6}
            bpm={bpm}
            chords={[chord.label]}
            onSelect={(i) => playGrid(bar * 24 + i)}
          />
        </section>
      )}
      {confirm && (
        <Modal
          title={confirm === 'delete' ? t('confirmRemove') : t('confirmRedo')}
          close={() => setConfirm(undefined)}
        >
          <p>
            {takeTitle} · {t('bars', { bars })} · {noteCount(t, take.length)}
            <br />
            {confirm === 'delete' ? t('removeHint') : t('redoHint')}
          </p>
          <div className="row jam-confirm">
            <button className="outline" onClick={() => setConfirm(undefined)}>
              {t('cancel')}
            </button>
            <button className={confirm === 'delete' ? 'outline live' : 'primary'} onClick={confirmChange}>
              {confirm === 'delete' ? t('delete') : t('countIn')}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
