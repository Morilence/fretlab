import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { downloadTab } from './downloadTab'
import type { Editor } from './useEditor'

export function Footer({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { playView, record } = editor
  const { hasNotes, saved, reviewing, practicing, steps, bpm, quarters, harmony, origin } = editor.score
  const { rate } = editor.playback
  return (
    <div className="tr-end">
      {(hasNotes || !saved) && (
        <span className={saved ? 'tr-status' : 'tr-warning'}>
          {reviewing ? '' : !saved ? t('saveError') : practicing ? t('practiceSaved') : t('draftSaved')}
        </span>
      )}
      {!hasNotes && !playView && <span>{t('startWriting')}</span>}
      {!hasNotes && playView && !record && !reviewing && <span>{t('startRecording')}</span>}
      {!playView && hasNotes && <span className="tr-key-hint">{t('keyboard')}</span>}
      {rate !== 1 && <span>{t('heardTempo', { bpm: Math.round(bpm * rate * 10) / 10 })}</span>}
      {playView && record && <span>{t('tapHint')}</span>}
      {hasNotes && (
        <button
          className="tr-action"
          onClick={() =>
            downloadTab({ steps, bpm, quarters }, harmony.enabled ? harmony.chords : undefined, origin)
          }
        >
          <Download size={16} />
          {t('download')}
        </button>
      )}
    </div>
  )
}
