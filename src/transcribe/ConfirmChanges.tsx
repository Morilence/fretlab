import { useTranslation } from 'react-i18next'
import { Modal } from '../ui'
import { suggestTab } from '../recognize'
import { emptyBar, strings } from './draft'
import type { Editor } from './useEditor'

export function ChangesModal({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { discard, setDiscard, overwrite, setOverwrite, review, savePreview, edit, setPerforming } = editor
  const { practicing, draft, reading } = editor.score
  return (
    <>
      {discard && (
        <Modal title={t('discardTitle')} close={() => setDiscard(null)}>
          <p>{t(practicing ? 'discardPractice' : 'discardDraft')}</p>
          <div className="tr-group">
            <button className="tr-action" onClick={() => setDiscard(null)}>
              {t('continuePreview')}
            </button>
            <button
              className="tr-action tr-danger"
              onClick={() => {
                review(null)
                setDiscard(null)
                discard()
              }}
            >
              {t('discardConfirm')}
            </button>
          </div>
        </Modal>
      )}
      {overwrite && reading && (
        <Modal
          title={practicing ? t('replacePractice') : t('saveExisting')}
          close={() => setOverwrite(false)}
        >
          {!practicing && <p>{t('appendHint', { bpm: draft.bpm })}</p>}
          <p>{t('replaceHint')}</p>
          <div className="tr-group">
            <button className="tr-reset" onClick={() => setOverwrite(false)}>
              {t('cancel')}
            </button>
            {!practicing && (
              <button
                className="tr-action tr-primary"
                onClick={() => {
                  const extra = suggestTab(
                    reading.notes,
                    draft.bpm,
                    reading.end - reading.start - reading.offset,
                    -reading.offset,
                    reading.track === 'vocals',
                    reading.easy
                  )
                  const prior = Array.from({ length: draft.steps.length / 2 }, (_, i) => !!draft.quarters[i])
                  edit(
                    [...draft.steps, ...extra.steps],
                    draft.steps.length,
                    false,
                    draft.bpm,
                    prior.concat(extra.quarters),
                    null,
                    extra.timing
                      ? (draft.timing ?? Array(draft.steps.length).fill(null)).concat(extra.timing)
                      : undefined
                  )
                  setPerforming(false)
                  review(null)
                }}
              >
                {t('append')}
              </button>
            )}
            <button className="tr-action tr-danger" onClick={savePreview}>
              {t('replace')}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
export function ConfirmClear({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { confirmClear, setConfirmClear, edit } = editor
  const { harmony, exercise, bpm, setRow } = editor.score
  return (
    <>
      {confirmClear && (
        <div className="tr-confirm">
          <span>{t('clearQuestion')}</span>
          <div className="tr-group">
            <button className="tr-action" onClick={() => setConfirmClear(false)}>
              {t('cancel')}
            </button>
            <button
              className="tr-action tr-danger"
              onClick={() => {
                harmony.reset()
                edit(
                  exercise?.groups.map(() => strings.map(() => null)) ?? emptyBar(),
                  0,
                  false,
                  bpm,
                  [],
                  null
                )
                setRow(exercise ? exercise.groups[0][0][0] - 1 : 0)
              }}
            >
              {t('clearConfirm')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
