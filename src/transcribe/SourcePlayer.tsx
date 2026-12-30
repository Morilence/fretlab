import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { AudioLines, FileMusic, LockKeyhole, Pause, Play, Repeat, SkipBack, Upload } from 'lucide-react'
import AnalyzeAudio from '../AnalyzeAudio'
import { tracks } from '../analysis'
import { timestamp } from './draft'
import { Waveform } from './Waveform'
import { SampleLoop } from './SampleLoop'
import { Speed } from './Toolbar'
import { useExerciseText } from './exercise'
import { useSourceAudio } from './useSourceAudio'
import type { Editor } from './useEditor'

export function SourcePlayer({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { source, sourceOpen: expanded, course, visible, shortcut } = editor
  const { exercise, practicing, draft, reviewing, origin } = editor.score
  const { player, solo, rate, changeRate, stopTab } = editor.playback
  const { name } = useExerciseText(exercise)
  const {
    recording,
    busy,
    setBusy,
    loaded,
    loop,
    setLoop,
    target,
    comparison,
    setTarget,
    onRead,
    open,
    seek,
    listen,
    toggle,
    selectRange,
    onPause,
    onEnded,
    startPractice,
  } = useSourceAudio(editor)
  const { file, buffer, samples, wave, start, end, time, playing, setPlaying, duration, error } = recording
  const displayName = exercise ? name + '.wav' : file?.name
  const compareLabel = origin
    ? t(comparison.name === 'vocals' ? 'compareVocal' : 'compareOriginal')
    : t('playOriginal')
  const pauseLabel = playing === 'vocals' ? t('pauseTrack', { track: tracks.vocals }) : t('pauseOriginal')

  const picker = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  return (
    <section
      ref={source}
      hidden={!expanded}
      className={drag ? 'tr-panel tr-source tr-drag' : 'tr-panel tr-source'}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        open(e.dataTransfer.files[0])
      }}
    >
      <input
        ref={picker}
        hidden
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
        onChange={(e) => {
          open(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <audio
        ref={player}
        preload="metadata"
        onPlay={() => setPlaying('mix')}
        onPause={onPause}
        onEnded={onEnded}
      />
      <audio ref={solo} onPlay={() => setPlaying(loaded.current)} onPause={onPause} onEnded={onEnded} />
      {!file ? (
        <div className="tr-start">
          <button className="tr-drop" onClick={() => picker.current?.click()}>
            <span>
              <Upload size={24} />
            </span>
            <strong>{t('importAudio')}</strong>
            <small>
              {t('formats')}
              <br />
              {t('splitHint')}
            </small>
            <span className="tr-private">
              <LockKeyhole size={13} /> {t('privacy')}
            </span>
          </button>
          {course ? (
            <button className="tr-action" onClick={startPractice}>
              <AudioLines size={16} /> {t('backExercise')}
            </button>
          ) : (
            visible && expanded && <SampleLoop begin={startPractice} />
          )}
        </div>
      ) : (
        <>
          <div className="tr-track">
            <FileMusic size={16} />
            <span title={displayName}>{displayName}</span>
            {duration > 0 ? (
              <time>
                {timestamp(time)} <span>/ {timestamp(duration)}</span>
              </time>
            ) : (
              !error && <small>{t('reading')}</small>
            )}
            {!practicing && !busy && (
              <>
                <button className="tr-reset" onClick={() => picker.current?.click()}>
                  <Upload size={14} /> {t('changeFile')}
                </button>
                <button className="tr-reset" onClick={() => open(null)}>
                  {t('remove')}
                </button>
              </>
            )}
          </div>
          {duration > 0 && (
            <>
              <div className="tr-player">
                <Waveform
                  wave={wave}
                  time={time}
                  duration={duration}
                  start={start}
                  end={end}
                  locked={busy === 'notes'}
                  loop={loop}
                  seek={seek}
                  select={selectRange}
                />
                <div className="tr-controls">
                  <button className="tr-action tr-primary" onClick={() => toggle()}>
                    {playing ? (
                      <Pause size={14} fill="currentColor" />
                    ) : (
                      <Play size={14} fill="currentColor" />
                    )}
                    {t(playing ? 'pauseTrack' : 'playTrack', { track: tracks[playing ?? target.name] })}
                  </button>
                  <button
                    className="tr-reset"
                    onClick={() => listen(true)}
                    title={start || end < duration ? t('restartRange') : t('restartAll')}
                  >
                    <SkipBack size={15} /> {t('restart')}
                  </button>
                  <button
                    className="tr-reset"
                    aria-pressed={loop}
                    onClick={() => {
                      if (!loop && (time < start || time >= end)) seek(start)
                      setLoop(!loop)
                    }}
                  >
                    <Repeat size={15} /> {loop ? t('looping') : t('loop')}
                  </button>
                  <Speed audio rate={rate} changeRate={changeRate} />
                </div>
              </div>
              <AnalyzeAudio
                visible={visible}
                samples={samples}
                buffer={buffer}
                file={file}
                listening={expanded ? playing : null}
                onTarget={setTarget}
                audition={toggle}
                whole={start === 0 && end === duration}
                fallback={draft.bpm}
                practice={practicing}
                onBusy={setBusy}
                start={start}
                end={end}
                stopAudio={() => {
                  stopTab()
                  solo.current?.pause()
                  player.current?.pause()
                }}
                reviewing={reviewing}
                onResult={(result) => onRead({ ...result, start, end })}
              />
              {!practicing && course && !busy && (
                <button className="tr-reset" onClick={startPractice}>
                  {t('backExercise')}
                </button>
              )}
              {shortcut &&
                createPortal(
                  <>
                    <button className="tr-action" onClick={() => toggle()}>
                      {playing ? pauseLabel : compareLabel}
                    </button>
                    {!origin && (start > 0 || end < duration) && (
                      <button className="tr-action" onClick={() => listen(true)}>
                        {t('replayRange')}
                      </button>
                    )}
                  </>,
                  shortcut
                )}
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="tr-warning">
          {t(error)}
        </p>
      )}
    </section>
  )
}
