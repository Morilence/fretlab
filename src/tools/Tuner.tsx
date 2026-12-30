import { Mic, MicOff, ChevronDown, Volume2, SlidersHorizontal, Square, AudioLines } from 'lucide-react'
import { useTranslation, Trans } from 'react-i18next'
import { hz, strings, pitch } from '../music'
import { Term } from '../Theory'
import Gauge from './Gauge'
import { useTuner } from './useTuner'

export default function Tuner() {
  const { t } = useTranslation('tools')
  const {
    tuned,
    index,
    mode,
    target,
    reading,
    cents,
    playing,
    offset,
    error,
    openMic,
    closeMic,
    reference,
    stop,
    selectString,
  } = useTuner()
  const status = playing
    ? t(tuned ? 'demoPitch' : offset < 0 ? 'demoFlat' : 'demoSharp')
    : mode === 'off'
      ? t('comparePitch')
      : mode === 'waiting'
        ? t('waiting')
        : cents === null
          ? t('pluck', { string: index + 1 })
          : tuned
            ? t('tuned')
            : Math.abs(cents) > 150
              ? t('checkNote')
              : cents < 0
                ? t('flat')
                : t('sharp')

  return (
    <>
      <section className="tl-panel tl-instrument">
        <div className="tl-title">
          <h2 className="tl-readout">
            <AudioLines />
            {playing ? t('demo') : mode === 'on' ? t('micOn') : t('manual')}
          </h2>
          <span className="tl-tag">A4 = 440 Hz</span>
        </div>
        <div className="tl-tuner" data-tuned={tuned}>
          <div className="tl-face">
            <Gauge ticks={50} value={cents === null ? null : Math.min(1, Math.max(0, (cents + 50) / 100))} />
            <div className="tl-pitch-value">
              <p>
                {t('string', { string: index + 1 })} · {hz(target).toFixed(2)} Hz
              </p>
              <strong>{pitch(target)}</strong>
              <b>{status}</b>
            </div>
            <div className="tl-scale">
              <span>−50</span>
              <span>0</span>
              <span>+50</span>
            </div>
          </div>
          <div className="tl-reading">
            {reading !== null && cents !== null && (
              <>
                <span>{reading.toFixed(1)} Hz</span>
                <span>
                  {cents > 0 ? '+' : ''}
                  {t('cents', { value: cents })}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="tl-actions">
          <button className="tl-main" onClick={mode === 'off' ? openMic : closeMic}>
            {mode === 'off' ? <Mic /> : <MicOff />}
            {mode === 'off' ? t('turnOn') : mode === 'waiting' ? t('cancel') : t('turnOff')}
          </button>
          <button onClick={() => reference(0)}>
            {playing && !offset ? <Square /> : <Volume2 />}
            {playing && !offset ? t('stopDemo') : t('reference')}
          </button>
        </div>
        <p className={error ? 'tl-error' : 'tl-beat-tip'}>{error ? t(error) : t('micPrivacy')}</p>
      </section>
      <section className="tl-panel tl-options">
        <h2>
          <SlidersHorizontal />
          {t('standard')}
        </h2>
        <div>
          <div className="tl-strings" aria-label={t('chooseString')}>
            {[5, 4, 3, 2, 1, 0].map((i) => (
              <button
                key={i}
                aria-pressed={index === i}
                title={hz(strings[i]).toFixed(2) + ' Hz'}
                onClick={() => selectString(i)}
              >
                <span>{t('string', { string: i + 1 })}</span>
                <i style={{ height: 1 + i * 0.65 }} />
                <b>{pitch(strings[i])}</b>
                <small>{hz(strings[i]).toFixed(1)} Hz</small>
              </button>
            ))}
          </div>
          <p className="tl-sub">{t('checkString', { string: index + 1 })}</p>
        </div>
        <details
          className="tl-tip"
          onToggle={(e) => {
            if (!e.currentTarget.open && playing && offset) reference(offset)
          }}
        >
          <summary>
            {t('intonation')}
            <ChevronDown size={16} />
          </summary>
          <p>
            <Trans
              t={t}
              i18nKey="offPitch"
              values={{ pitch: pitch(target) }}
              components={{
                cents: (
                  <Term
                    topic="tuning"
                    label={t('thirtyCents')}
                    detail={t('centsTip', { pitch: pitch(target) })}
                    onOpen={stop}
                  />
                ),
              }}
            />
          </p>
          <div className="tl-choices">
            {[-30, 30].map((detune) => (
              <button key={detune} className="tl-audition" onClick={() => reference(detune)}>
                {playing && offset === detune ? <Square /> : <Volume2 />}
                {playing && offset === detune
                  ? t('stopDemo')
                  : t(detune < 0 ? 'flatToPitch' : 'sharpToPitch')}
              </button>
            ))}
          </div>
        </details>
      </section>
    </>
  )
}
