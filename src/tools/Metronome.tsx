import { useEffect, useRef, useState } from 'react'
import {
  Timer,
  ChevronDown,
  Minus,
  Plus,
  Play,
  Square,
  MousePointerClick,
  Volume2,
  SlidersHorizontal,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { audio } from '../audio'
import { Term } from '../Theory'
import { useSaved, useTransport } from '../music'
import Gauge from './Gauge'

const meters = [
  { count: 2, unit: 4, accents: [0] },
  { count: 3, unit: 4, accents: [0] },
  { count: 4, unit: 4, accents: [0] },
  { count: 6, unit: 8, accents: [0, 3] },
]

const subdivisions = [
  {
    label: 'none',
    countIn: [],
    tip: 'singleTip',
  },
  {
    label: 'duplets',
    countIn: ['and'],
    tip: 'dupletTip',
  },
  {
    label: 'triplets',
    countIn: ['tri', 'plet'],
    tip: 'tripletTip',
  },
  {
    label: 'fourths',
    countIn: ['e', 'and', 'a'],
    tip: 'fourTip',
  },
]

const rhythmExercises: Record<number, { bpm: number; division: number; title: string; tip: string }> = {
  4: {
    bpm: 60,
    division: 2,
    title: 'openATitle',
    tip: 'openATip',
  },
  5: {
    bpm: 56,
    division: 2,
    title: 'skipTitle',
    tip: 'skipTip',
  },
  22: {
    bpm: 66,
    division: 1,
    title: 'slideTitle',
    tip: 'slideTip',
  },
}

function useMetronome(lesson?: number) {
  const preset = lesson === undefined ? undefined : rhythmExercises[lesson]
  const [rhythm, setRhythm] = useSaved(
    'metronome',
    {
      bpm: preset?.bpm ?? 80,
      meter: 2,
      division: preset?.division ?? 1,
      accents: [0],
    },
    lesson === undefined
  )
  const live = useRef(rhythm)
  const { pos, playing, start, stop } = useTransport()
  const [preview, setPreview] = useState(false)
  const comparing = preview && playing
  const { bpm, meter, division, accents } = comparing
    ? pos < 6
      ? { bpm: 72, meter: 1, division: 2, accents: [0] }
      : { bpm: 144, meter: 3, division: 1, accents: [0, 3] }
    : rhythm
  const { count, unit } = meters[meter]
  const subdivision = subdivisions[division - 1]
  const exercise = meter === 2 && preset?.division === division ? preset : undefined
  const tick = comparing ? pos % 6 : pos
  const [taps, setTaps] = useState<number[]>([])
  useEffect(() => {
    if (!taps.length) return
    const id = window.setTimeout(() => setTaps([]), 2150)
    return () => window.clearTimeout(id)
  }, [taps])

  function run(next: typeof rhythm) {
    setPreview(false)
    start(
      meters[next.meter].count * next.division,
      () => 60 / live.current.bpm / next.division,
      (i, at) => {
        if (i % next.division) audio.drum('click', at, 0.27)
        else audio.drum(live.current.accents.includes(i / next.division) ? 'accent' : 'click', at)
      },
      true
    )
  }
  function compareMeters() {
    if (comparing) return stop()
    setPreview(true)
    // Keep all twelve eighth notes equally spaced so only the grouping changes.
    start(12, 60 / 144, (i, at) => {
      if (i === 0 || i === 6 || i === 9) audio.drum('accent', at)
      else audio.drum('click', at, i < 6 && i % 2 ? 0.27 : 0.8)
    })
  }
  function change(changes: Partial<typeof rhythm>) {
    const next = { ...rhythm, ...changes }
    live.current = next
    setRhythm(next)
    if (playing && (next.division !== division || next.meter !== meter)) run(next)
  }
  function tap() {
    const now = performance.now()
    const recent = [...taps.slice(-6), now]
    setTaps(recent)
    if (recent.length > 1) {
      const value = Math.round((60000 * (recent.length - 1)) / (now - recent[0]))
      change({ bpm: Math.max(30, Math.min(240, value)) })
    }
  }
  return {
    bpm,
    meter,
    division,
    accents,
    count,
    unit,
    subdivision,
    exercise,
    tick,
    taps,
    tap,
    comparing,
    preset,
    stop,
    change,
    compareMeters,
    playing,
    toggle: () => (playing ? stop() : run(rhythm)),
  }
}

export default function Metronome({ lesson }: { lesson?: number }) {
  const { t } = useTranslation('tools')
  const clock = useMetronome(lesson)
  const {
    bpm,
    division,
    accents,
    count,
    unit,
    subdivision,
    tick,
    taps,
    tap,
    comparing,
    stop,
    change,
    playing,
    toggle,
  } = clock
  const accentLabel = accents.length
    ? t('accentOn', {
        beats: [...accents]
          .sort()
          .map((i) => i + 1)
          .join(t('listSep')),
      })
    : t('noAccent')
  return (
    <>
      <section className="tl-panel tl-instrument">
        <div className="tl-title">
          <h2 className="tl-readout">
            <Timer />
            {comparing ? t('compareAccents') : playing ? t('clicking') : t('clickNumber')}
          </h2>
          <span className="tl-tag">{t('meter', { meter: count + '/' + unit })}</span>
        </div>
        <div className="tl-speed">
          <button
            aria-label={t('slower')}
            className="tl-step"
            disabled={comparing || bpm <= 30}
            onClick={() => change({ bpm: bpm - 1 })}
          >
            <Minus />
          </button>
          <div className="tl-face">
            <Gauge
              ticks={count * division}
              division={division}
              accents={accents}
              value={playing ? (tick + 0.5) / (count * division) : null}
            />
            <div className="tl-beats">
              {Array.from({ length: count }, (_, i) => (
                <button
                  key={i}
                  style={{
                    left: 50 + 32 * Math.sin(((i + 0.5) / count - 0.5) * Math.PI) + '%',
                    top: 94 - 64 * Math.cos(((i + 0.5) / count - 0.5) * Math.PI) + '%',
                  }}
                  aria-label={t('accentToggle', { beat: i + 1 })}
                  disabled={comparing}
                  aria-pressed={accents.includes(i)}
                  data-active={Math.floor(tick / division) === i}
                  onClick={() =>
                    change({
                      accents: accents.includes(i) ? accents.filter((x) => x !== i) : [...accents, i],
                    })
                  }
                >
                  {i + 1}
                  {division > 1 && (
                    <span>
                      {[i + 1, ...subdivision.countIn.map((key) => t(key))].map((syllable, j) => (
                        <i key={j} data-active={tick === i * division + j}>
                          {syllable}
                        </i>
                      ))}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className="tl-tempo-value">
              <strong>{bpm}</strong>
              <Term
                topic="tempo"
                label="BPM"
                detail={t(unit === 8 ? 'bpmEighth' : 'bpmQuarter', { bpm })}
                onOpen={stop}
              />
            </div>
          </div>
          <button
            aria-label={t('faster')}
            className="tl-step"
            disabled={comparing || bpm >= 240}
            onClick={() => change({ bpm: bpm + 1 })}
          >
            <Plus />
          </button>
        </div>
        <div className="tl-range">
          <input
            type="range"
            aria-label={t('bpm')}
            disabled={comparing}
            min={30}
            max={240}
            value={bpm}
            style={{
              background: 'linear-gradient(90deg, var(--lime) ' + (bpm - 30) / 2.1 + '%, #404146 0)',
            }}
            onChange={(event) => change({ bpm: event.target.valueAsNumber })}
          />
          <div>
            <span>30</span>
            <span>100</span>
            <span>170</span>
            <span>240</span>
          </div>
        </div>
        <p className="tl-beat-tip">
          {comparing
            ? unit === 4
              ? t('groupTwo')
              : t('groupThree')
            : t('clicks', { clicks: count * division, accentLabel })}
        </p>
        <div className="tl-actions">
          <button className="tl-main" onClick={toggle}>
            {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
            {playing ? t('stop') : t('start')}
          </button>
          <button onClick={tap} disabled={comparing} title={t('tapTip')}>
            <MousePointerClick />
            {!taps.length ? t('tap') : taps.length === 1 ? t('tapAgain') : t('keepTapping')}
          </button>
        </div>
      </section>
      <RhythmSettings clock={clock} />
    </>
  )
}

function RhythmSettings({ clock }: { clock: ReturnType<typeof useMetronome> }) {
  const { t } = useTranslation('tools')
  const {
    meter,
    division,
    count,
    unit,
    subdivision,
    exercise,
    comparing,
    preset,
    stop,
    change,
    compareMeters,
  } = clock
  return (
    <section className="tl-panel tl-options">
      <h2>
        <SlidersHorizontal />
        {t('rhythm')}
      </h2>
      <div>
        <h3>
          <Term
            topic="beat"
            label={t('timeSignature')}
            onOpen={stop}
            detail={unit === 8 ? t('sixBeats') : t('meterTip', { beats: count })}
          />
        </h3>
        <div className="tl-choices">
          {meters.map((m, i) => (
            <button
              key={i}
              disabled={comparing}
              aria-pressed={meter === i}
              onClick={() => i !== meter && change({ meter: i, accents: m.accents })}
            >
              {m.count}/{m.unit}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3>
          <Term
            topic="subdivision"
            label={unit === 4 ? t('subdivide') : t('subdivideEighth')}
            detail={t('divide', {
              note: t(unit === 4 ? 'quarter' : 'eighth'),
              division,
              clicks: count * division,
            })}
            onOpen={stop}
          />
        </h3>
        <div className="tl-choices tl-divisions">
          {subdivisions.map(({ label }, i) => (
            <button
              key={label}
              disabled={comparing}
              aria-pressed={division === i + 1}
              onClick={() => change({ division: i + 1 })}
            >
              <span>
                {Array.from({ length: i + 1 }, (_, j) => (
                  <i key={j} />
                ))}
              </span>
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      <details
        className="tl-tip"
        open={!!preset}
        onToggle={(e) => {
          if (!e.currentTarget.open && comparing) stop()
        }}
      >
        <summary>
          {comparing
            ? t('whyTempo')
            : exercise
              ? t('lessonTitle', { title: t(exercise.title) })
              : t('practiceAccent')}
          <ChevronDown size={16} />
        </summary>
        <p>
          {comparing
            ? t('compareTip')
            : unit === 8
              ? t('sixTip', { division, strokes: division * 3 })
              : t((exercise ?? subdivision).tip)}
        </p>
        <button className="tl-audition" onClick={compareMeters}>
          {comparing ? <Square /> : <Volume2 />}
          {comparing ? t('stopDemo') : t('listenAccents')} · 3/4 → 6/8
        </button>
      </details>
    </section>
  )
}
