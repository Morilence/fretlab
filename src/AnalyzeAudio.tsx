import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Headphones, Layers, ScanLine, Square } from 'lucide-react'
import { tracks } from './analysis'
import { type AnalysisProps, useAudioAnalysis } from './useAudioAnalysis'

export default function AnalyzeAudio(props: AnalysisProps) {
  const { t } = useTranslation('analysis')
  const { buffer, samples, whole, reviewing, practice, listening } = props
  const {
    phase,
    stage,
    elapsed,
    progress,
    splitting,
    queued,
    setQueued,
    stems,
    error,
    showAll,
    toggleWeak,
    busy,
    channels,
    track,
    hidden,
    exportTrack,
    listen,
    cancel,
    split,
    transcribe,
    loadBundle,
  } = useAudioAnalysis(props)
  const modelPicker = useRef<HTMLInputElement>(null)
  function status() {
    if (error) return t(error)
    if (busy) {
      const label = phase.track
        ? t(phase.key, { track: tracks[phase.track] })
        : t(phase.key, phase.values ?? {})
      const detail =
        !splitting && phase.values?.total ? t('recognizingPart', { ...phase.values, stage: label }) : label
      return [
        detail,
        t('elapsed', { n: elapsed }),
        queued && t(whole ? 'queuedSong' : 'queuedPart'),
        elapsed >= 6 && t('canWrite'),
      ]
        .filter(Boolean)
        .join(' · ')
    }
    if (samples === undefined) return t('limits')
    if (!samples) return t('preparing')
    if (reviewing) return t('reviewing')
    if (practice) return t('practice')
    if (!stems) return t('available')
    if (track === 'drums') return t('drumsHint')
    if (track === 'vocals') return t('vocalsHint')
    if (track === 'bass') return t('bassHint')
    if (track === 'piano') return t('pianoHint')
    return t('trackHint')
  }
  return (
    <div className="tr-analyze">
      <div className="tr-head">
        <div>
          <strong>
            {busy
              ? stage === 'setup'
                ? t('setup')
                : (stage === 'download' ? t('download') : splitting ? t('split') : t('transcribe')) +
                  ' · ' +
                  progress +
                  '%'
              : stems
                ? t('choices', { n: 6 - hidden })
                : t('automatic')}
          </strong>
          <p className={error ? 'tr-warning' : 'tr-status'} role="status">
            {status()}
          </p>
        </div>
        <div className="tr-group">
          {buffer && !practice && !stems && (!busy || stage === 'download') && (
            <>
              <input
                hidden
                ref={modelPicker}
                type="file"
                accept=".fretmodel"
                onChange={(event) => {
                  const bundle = event.target.files?.[0]
                  event.target.value = ''
                  if (!bundle) return
                  loadBundle(bundle)
                }}
              />
              <button className="tr-action" onClick={() => modelPicker.current?.click()}>
                {t('loadLocal')}
              </button>
            </>
          )}
          {busy ? (
            <>
              <button className="tr-action" onClick={cancel}>
                <Square size={13} />
                {splitting ? t('cancelSplit') : t('cancelDetection')}
              </button>
              {splitting && !queued && (
                <button
                  className="tr-reset"
                  onClick={() => {
                    cancel()
                    transcribe('mix')
                  }}
                >
                  {t('direct')}
                </button>
              )}
              {splitting && !queued && (
                <button
                  className="tr-action tr-primary"
                  onClick={() => {
                    setQueued(true)
                  }}
                >
                  <ScanLine size={16} />
                  {whole ? t('queueAll') : t('queueExcerpt')}
                </button>
              )}
            </>
          ) : (
            <>
              {stems && (
                <button className="tr-action" onClick={exportTrack}>
                  <Download size={15} />
                  {t('wav', { track: tracks[track] })}
                </button>
              )}
              {!reviewing && (
                <>
                  {!practice && !stems && (
                    <button className="tr-action" disabled={!buffer} onClick={() => split()}>
                      <Layers size={16} />
                      {t('separate')}
                    </button>
                  )}
                  {track !== 'drums' && (
                    <button
                      className="tr-action tr-primary"
                      disabled={!samples}
                      onClick={() => transcribe(track)}
                    >
                      <ScanLine size={16} />
                      {practice ? t('detect') : t(whole ? 'whole' : 'excerpt', { track: tracks[track] })}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
      {progress !== null && (
        <progress aria-label={t('progress')} max={100} value={progress < 0 ? undefined : progress} />
      )}
      {stems && (
        <>
          <div className="tr-stems">
            {channels
              .filter((c) => c.active || showAll)
              .map(({ name, path, active }) => (
                <button
                  key={name}
                  className="tr-action"
                  aria-pressed={track === name}
                  disabled={busy}
                  onClick={() => listen(name)}
                >
                  {listening === name ? <Square size={13} fill="currentColor" /> : <Headphones size={14} />}
                  {tracks[name]}
                  {!active ? ' · ' + t('weak') : ''}
                  <svg aria-hidden width="60" height="24" viewBox="0 0 128 80" preserveAspectRatio="none">
                    <path d={path} stroke="currentColor" strokeWidth="2.7" />
                  </svg>
                </button>
              ))}
          </div>
          {hidden > 0 && (
            <button className="tr-weak" disabled={busy} onClick={toggleWeak}>
              {showAll ? t('hideWeak') : t('showWeak', { n: hidden })}
            </button>
          )}
        </>
      )}
    </div>
  )
}
