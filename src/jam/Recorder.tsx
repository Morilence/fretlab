import { useTranslation } from 'react-i18next'
import { Circle, Repeat2, Undo2, Volume2, VolumeX } from 'lucide-react'
import { PlayIcon, Select } from '../ui'
import { noteCount } from './soloTab'
import type { JamSession } from './useJamSession'

export function Recorder({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const {
    empty,
    take,
    record,
    undo,
    restore,
    replay,
    dub,
    muteSolo,
    playing,
    run,
    bars,
    hasTake,
    root,
    changeLength,
    stop,
    setConfirm,
  } = session
  return (
    <div className="row recorder">
      {empty && !take.length && <span className="muted">{t('empty')}</span>}
      {!record && !take.length && !!undo?.length && (
        <button className="text-link" onClick={restore}>
          <Undo2 size={14} />
          {t('undoRemove')}
        </button>
      )}
      {replay && (
        <button
          className={'outline jam-mute' + (!dub ? ' muted' : '')}
          aria-pressed={!dub}
          onClick={muteSolo}
        >
          {dub ? <Volume2 size={16} /> : <VolumeX size={16} />}
          {dub ? t('mute') : t('unmute')}
        </button>
      )}
      {!playing && take.length > 0 && (
        <button className="outline jam-replay" onClick={() => run('replay')}>
          <PlayIcon active={false} size={13} /> {t('replay')}
        </button>
      )}
      {!record && !replay && (
        <div className="jam-capture">
          <Select
            label={t('length')}
            options={[4, 8].map(
              (size) =>
                t('bars', { bars: size }) +
                (size !== bars && hasTake(root, size) ? ' · ' + t('recorded') : '')
            )}
            value={bars === 4 ? 0 : 1}
            onChange={(n) => changeLength(n ? 8 : 4)}
          />
          <button
            className="outline jam-record"
            title={t('countInTip')}
            onClick={() => {
              if (take.length) {
                stop()
                setConfirm('redo')
              } else run('record')
            }}
          >
            <Circle color="#ff805f" fill="#ff805f" size={12} />
            {take.length ? t('redo') : t('capture')}
          </button>
        </div>
      )}
    </div>
  )
}

export function Timeline({ session }: { session: JamSession }) {
  const { t } = useTranslation('jam')
  const {
    record,
    replay,
    empty,
    take,
    countIn,
    atBeat,
    trace,
    dub,
    playing,
    bar,
    bars,
    chords,
    currentTick,
  } = session
  if (!record && !replay && !(empty && take.length > 0)) return null
  return (
    <div className={'jam-timeline' + (record ? ' recording' : '')}>
      <div className="jam-status">
        <strong role="status">
          {countIn ? (
            <>
              {t('ready')} <b key={atBeat}>{-atBeat}</b>
            </>
          ) : record ? (
            <>
              <i />
              {t('recording')} · {noteCount(t, trace.length)}
            </>
          ) : replay ? (
            <>
              <Repeat2 size={15} />
              {dub ? t('loop') : t('muted')}
            </>
          ) : (
            t('empty')
          )}
        </strong>
        <span>
          {countIn
            ? t('wait')
            : playing
              ? t('progress', { bar: bar + 1, bars, beat: (atBeat % 4) + 1 })
              : t('kept')}
        </span>
      </div>
      <div className="jam-measures">
        {Array.from({ length: bars }, (_, i) => (
          <div className={'jam-measure' + (i === bar ? ' current' : '')} key={i}>
            <div>
              <span>{i + 1}</span>
              {chords[i % 4].label}
            </div>
            <div className="jam-lane">
              {trace.map(
                ({ tick, spot }) =>
                  Math.floor(tick / 24) === i && (
                    <i
                      key={tick + '-' + spot.s}
                      style={{
                        left: (((tick % 24) + 0.5) / 24) * 100 + '%',
                        top: ((spot.s + 0.5) / 6) * 100 + '%',
                      }}
                    />
                  )
              )}
              {i === bar && currentTick >= 0 && (
                <b style={{ left: (((currentTick % 24) + 0.5) / 24) * 100 + '%' }} />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
