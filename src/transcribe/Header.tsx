import { useTranslation } from 'react-i18next'
import { AudioLines, ChevronLeft, ChevronRight, Guitar, PencilLine, ScanLine } from 'lucide-react'
import { useExerciseText } from './exercise'
import type { Editor } from './useEditor'

export function Header({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const {
    playView,
    sourceOpen,
    echoPlayback,
    performing,
    setPerforming,
    setRecord,
    arranging,
    arrange,
    showSource,
    changeSource,
    switchMode,
  } = editor
  const { exercise, practicing, detected, reviewing, hasNotes, harmony } = editor.score
  const { stopAll } = editor.playback
  const { hint } = useExerciseText(exercise)
  return (
    <header className="tr-intro">
      <div>
        {exercise?.echo && (
          <a href="#/ear?mode=echo" className="text-link">
            <ChevronLeft size={15} />
            {t('backEcho')}
          </a>
        )}
        <h1>{exercise?.echo ? t('harmonize') : practicing ? t('dictation') : t('studio')}</h1>
        {exercise && (sourceOpen || !playView || echoPlayback) && <p>{hint}</p>}
      </div>
      <div className="tr-group">
        {practicing && (
          <button
            className="tr-reset"
            onClick={() => {
              stopAll()
              changeSource(switchMode)
            }}
          >
            <ChevronLeft size={15} /> {t('backDraft')}
          </button>
        )}
        <div className="view-tabs">
          <button
            className={detected ? 'tr-ready' : undefined}
            aria-pressed={sourceOpen}
            onClick={() => {
              showSource(true)
            }}
          >
            {detected ? <ScanLine size={16} /> : <AudioLines size={16} />}
            {detected ? t('viewResult') : practicing ? t('reference') : t('audio')}
          </button>
          {reviewing ? (
            <button aria-pressed={!sourceOpen} onClick={() => showSource(false)}>
              <ScanLine size={16} />
              {t('preview')}
            </button>
          ) : (
            <>
              <button
                aria-pressed={!sourceOpen && !performing}
                onClick={() => {
                  showSource(false)
                  setPerforming(false)
                  setRecord(false)
                }}
              >
                <PencilLine size={15} />
                {t('edit')}
              </button>
              <button
                aria-pressed={!sourceOpen && performing}
                onClick={() => {
                  showSource(false)
                  setPerforming(true)
                }}
              >
                <Guitar size={16} />
                {t('play')}
              </button>
            </>
          )}
        </div>
        {hasNotes && (
          <button
            className="tr-action"
            aria-expanded={!sourceOpen && arranging}
            onClick={() => {
              arrange(sourceOpen || !arranging)
              showSource(false)
            }}
          >
            {!sourceOpen && arranging ? t('hideChords') : t('addChords')}
            {harmony.enabled && t('backingOn')} <ChevronRight size={15} />
          </button>
        )}
      </div>
    </header>
  )
}
