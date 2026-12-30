import { useTranslation } from 'react-i18next'
import { AudioLines, ChevronRight, SkipBack, Square } from 'lucide-react'
import { tracks } from '../analysis'
import { autoBpm, timestamp, type Preview } from './draft'
import type { Editor } from './useEditor'

function Timing({ reading, align }: { reading: Preview; align: Editor['align'] }) {
  const { t } = useTranslation('tab')
  const { bpm } = reading
  return (
    <div className="tr-calibrate">
      <label>
        {t('tempo')}
        <input
          key={'bpm-' + bpm}
          aria-label={t('detectedTempo')}
          type="number"
          min={40}
          max={200}
          step={0.01}
          defaultValue={bpm}
          onBlur={(e) => {
            const next = e.currentTarget.valueAsNumber
            if (e.target.validity.valid && Number.isFinite(next)) align(next, reading.offset)
            else e.currentTarget.value = String(bpm)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        BPM
      </label>
      <label>
        {t('beatOffset')}
        <input
          key={'offset-' + reading.offset}
          aria-label={t('beatOffsetSeconds')}
          type="number"
          step={0.01}
          min={0}
          max={Math.min(2, reading.end - reading.start - 0.01)}
          defaultValue={reading.offset.toFixed(2)}
          onBlur={(e) => {
            if (e.target.value && e.target.validity.valid) align(bpm, e.target.valueAsNumber)
            else e.target.value = reading.offset.toFixed(2)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        {t('seconds')}
      </label>
      <span>
        {bpm === reading.tempo.bpm * 2 && t('doubleTempo')}
        {t('alignHint')}
      </span>
      {(reading.offset !== reading.tempo.offset || bpm !== autoBpm(reading)) && (
        <button className="tr-reset" onClick={() => align(autoBpm(reading), reading.tempo.offset)}>
          {t('resetTiming')}
        </button>
      )}
    </div>
  )
}

export function Review({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { calibrating, setCalibrating, align } = editor
  const { origin, reading, setReading, proposal, exercise, steps, bpm } = editor.score
  const { current, stopAll, hearSinging, following, select, hearLeap } = editor.playback
  if (!origin && !reading) return null
  return (
    <div className="tr-review">
      {proposal && reading && (
        <div className="tr-head">
          <div className="tr-group">
            <strong>{t('trackNotes', { track: tracks[reading.track], count: proposal.count })}</strong>
            {reading.track === 'vocals' && !exercise && (
              <div className="tr-speed">
                {['fullRange', 'tabEasy'].map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={reading.easy === !!i}
                    onClick={() => {
                      stopAll()
                      setReading({ ...reading, easy: !!i })
                    }}
                  >
                    {t(name)}
                  </button>
                ))}
              </div>
            )}
            {reading.track === 'vocals' && !exercise && (
              <button className="tr-action tr-singing" onClick={hearSinging} title={t('phrasingHint')}>
                {following ? <Square size={14} /> : <AudioLines size={15} />}
                {following ? t('stopPreview') : t('phrasing')}
              </button>
            )}
            {exercise && t('unsaved')}
          </div>
          {!exercise && (
            <button
              className="tr-reset"
              aria-expanded={calibrating}
              onClick={() => setCalibrating(!calibrating)}
            >
              <span className={reading.tempo.confident ? '' : 'tr-warning'}>
                {bpm} BPM{!reading.tempo.confident && t('unconfirmed')}
              </span>
              {calibrating ? t('hideCalibration') : t('calibrate')} <ChevronRight size={14} />
            </button>
          )}
        </div>
      )}
      {reading && !exercise && calibrating && <Timing reading={reading} align={align} />}
      {origin && (
        <div className="tr-scrub">
          <button onClick={() => select(0)} title={t('rewind')} aria-label={t('rewind')}>
            <SkipBack size={14} />
          </button>
          <time>{timestamp(Math.min(origin.end, origin.start + origin.offset + (current * 30) / bpm))}</time>
          <div>
            <input
              aria-label={reading ? t('previewPosition') : t('draftPosition')}
              type="range"
              min={0}
              max={steps.length - 1}
              value={current}
              onChange={(e) => select(e.target.valueAsNumber)}
            />
            {proposal?.review.map((i) => (
              <i key={i} style={{ left: (i * 100) / (steps.length - 1) + '%' }} />
            ))}
          </div>
          <time>{timestamp(origin.end)}</time>
          {proposal && proposal.review.length > 0 && (
            <button title={t('leapHint')} onClick={() => hearLeap(proposal.review)}>
              {t('checkLeaps', { count: proposal.review.length })} <ChevronRight size={13} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function ReviewNotice({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { proposal, reading, practicing, mismatch } = editor.score
  return (
    <>
      {proposal && (practicing || reading?.easy || reading?.track === 'vocals' || proposal.omitted > 0) && (
        <div className="tr-notice">
          <span>
            {practicing
              ? t('lockedHint')
              : reading?.easy
                ? t('easyHint')
                : reading?.track === 'vocals'
                  ? t('vocalHint')
                  : ''}
            {reading?.track === 'vocals'
              ? proposal.review.length > 0 && t('orangeHint')
              : proposal.omitted > 0 && t('omitted', { count: proposal.omitted })}
            {mismatch >= 0 && (
              <span className="tr-warning">
                {' '}
                {t('mismatch', { bar: Math.floor(mismatch / 8) + 1, slot: (mismatch % 8) + 1 })}
              </span>
            )}
          </span>
        </div>
      )}
    </>
  )
}
