import { useTranslation } from 'react-i18next'
import { positionLabel } from './fretText'
import { useContext, useEffect, useRef, useState } from 'react'
import { ArrowRight, AudioLines, Box, ChevronRight, Dices, MoveRight, Rotate3D, Volume2 } from 'lucide-react'
import { Board, type Spot } from './Board'
import { audio } from './audio'
import { GuitarContext, names, pitch, scales, spell, strings, touchPractice, useTransport } from './music'
import { chordShapes } from './tools/chordShapes'
import { PlayIcon } from './ui'
import './playroom.css'

// Each pad has an open voicing. The adjacent quality can be auditioned
// without changing the exercise selected in the score reader.
const sets = [
  [
    [9, 1],
    [0, 0],
    [7, 0],
    [4, 1],
  ],
  [
    [2, 0],
    [9, 0],
    [4, 1],
    [7, 0],
  ],
  [
    [4, 0],
    [9, 0],
    [2, 1],
    [9, 1],
  ],
]
const symbol = (root: number, type: number) => names[root] + (type ? 'm' : '')
const spots = (frets: number[]) => frets.flatMap((f, i) => (f < 0 ? [] : [{ s: 5 - i, f }]))

function sweep(root: number, type: number, at: number) {
  spots(chordShapes(root, type)[0].frets).forEach(({ s, f }, i) =>
    audio.note(strings[s] + f, at + i * 0.032, 2.4, 0.59, s + 1)
  )
}

export default function Playroom() {
  const { t } = useTranslation('instrument')
  const tonesText = [t('root'), t('third'), t('fifth')]
  const guitar = useContext(GuitarContext)
  const [set, choose] = useState(0)
  const [index, select] = useState(0)
  const [other, flip] = useState(false)
  const [near, zoom] = useState(false)
  const [flat, fallback] = useState(false)
  const [hit, press] = useState<Spot>()
  const [attack, strike] = useState(0)
  const transport = useTransport()
  const pads = sets[set]
  const current = transport.playing ? transport.pos : index
  const [root, initial] = pads[current]
  const type = other ? 1 - initial : initial
  const name = symbol(root, type)
  const frets = chordShapes(root, type)[0].frets
  const shape = spots(frets)
  const third = type ? 3 : 4
  const tones = scales[type + 8].steps
  const painted = transport.playing || (!hit && attack > 0)
  const controls = useRef<HTMLDivElement>(null)
  const detail = near || flat

  useEffect(() => {
    if (!attack) return
    const timer = window.setTimeout(() => strike(0), 1080)
    return () => window.clearTimeout(timer)
  }, [attack])

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || document.querySelector('dialog[open]')) return
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]'))
        return
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault()
        controls.current?.querySelectorAll('button')[+e.key - 1].click()
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])

  function play(i: number, change = false, group = set) {
    transport.stop()
    touchPractice()
    const [key, quality] = sets[group][i]
    select(i)
    choose(group)
    flip(change)
    press(undefined)
    strike((n) => n + 1)
    sweep(key, change ? 1 - quality : quality, audio.now() + 0.012)
  }
  function pick(p: Spot) {
    if (transport.playing) {
      select(current)
      transport.stop()
    }
    press(p)
    strike((n) => n + 1)
  }
  function listen() {
    if (transport.playing) {
      select(current)
      transport.stop()
      return
    }
    flip(false)
    press(undefined)
    strike(0)
    transport.start(
      pads.length,
      1.55,
      (i, at) => sweep(pads[i][0], pads[i][1], at),
      false,
      () => select(3)
    )
  }
  return (
    <section className="playroom" data-near={detail || undefined} data-guitar={guitar} aria-label={t('demo')}>
      <div className="sound-stage">
        <div className="sound-light" aria-hidden>
          <svg
            key={attack + ':' + transport.pos}
            className={painted || attack ? 'pulse' : ''}
            viewBox="0 0 1440 520"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="spectrum">
                <stop stopColor="currentColor" stopOpacity="0" />
                <stop offset=".46" stopColor="currentColor" stopOpacity=".7" />
                <stop offset=".8" stopColor="currentColor" stopOpacity=".28" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".5" />
              </linearGradient>
            </defs>
            {Array.from({ length: 21 }, (_, i) => (
              <path
                key={i}
                stroke="url(#spectrum)"
                strokeWidth={i % 5 ? 0.6 : 1.1}
                fill="none"
                d={`M 150 ${245 + i * 9} C 600 ${680 - i * 11}, 775 ${-200 + i * 13}, 1145 ${150 + i * 11} S 1490 ${60 + i * 4}, 1650 60`}
              />
            ))}
          </svg>
        </div>
        <div className="pedestal" aria-hidden />
        <div className="instrument-area">
          <Board
            root={root}
            mode={8 + type}
            voicing={frets}
            overview={!detail}
            onNeck={() => zoom(true)}
            positions={shape}
            onUnavailable={() => fallback(true)}
            active={hit && attack ? [hit] : painted ? shape : []}
            attack={attack}
            onPick={pick}
            follow
          />
        </div>
        <div className="play-copy">
          <div className="stage-kicker">
            <AudioLines size={15} /> {t('demo')}
          </div>
          <div className="chord-name">
            <h1 key={name}>{name}</h1>
            <a href={'#/tools/chords?root=' + root + '&type=' + type}>
              {t(type ? 'minor' : 'major', { name: names[root] })} <ChevronRight size={14} />
            </a>
          </div>
          <div className="tone-pins">
            {tones.map((step, i) => {
              const p = shape.find(({ s, f }) => (strings[s] + f - root) % 12 === step)!
              return (
                <button
                  key={step}
                  onClick={() => {
                    pick(p)
                    touchPractice()
                    audio.pluck(strings[p.s] + p.f, p.s + 1)
                  }}
                  title={t('previewTone', { tone: tonesText[i] })}
                  className={hit && (strings[hit.s] + hit.f - root) % 12 === step ? 'lit' : ''}
                >
                  <b>{spell(root, step)}</b>
                  {tonesText[i]}
                </button>
              )
            })}
          </div>
          <div className="play-actions">
            <button className="primary" onClick={() => play(current, other)}>
              <Volume2 size={17} />
              {t('strum')}
            </button>
            <button className="swap-tone" onClick={() => play(current, !other)}>
              {name} <MoveRight size={17} /> {symbol(root, 1 - type)}
            </button>
          </div>
          <p>{t(type ? 'raise' : 'lower', { from: spell(root, third), to: spell(root, 7 - third) })}</p>
        </div>
        {!flat && (
          <div className="stage-hint">
            {detail ? (
              <button onClick={() => zoom(false)}>
                <Box size={16} />
                {t('fullView')}
              </button>
            ) : (
              <span>
                <Rotate3D size={17} />
                {t('rotateHint')}
              </span>
            )}
          </div>
        )}
        <div className="note-result" aria-live="polite">
          {hit && (
            <span key={hit.f * 6 + hit.s}>
              {pitch(strings[hit.s] + hit.f)}　{positionLabel(hit.s + 1, hit.f)}
            </span>
          )}
          {!hit && (detail ? <small>{t('tapHint')}</small> : <em>{t('swipe')}</em>)}
        </div>
      </div>
      <div className="chord-rack">
        <div className="rack-play">
          <button aria-label={transport.playing ? t('stopLoop') : t('previewLoop')} onClick={listen}>
            <PlayIcon active={transport.playing} size={17} />
          </button>
          <div>
            <strong>{transport.playing ? t('playing') : t('progression')}</strong>
            <small>{t('hotkeys')}</small>
          </div>
        </div>
        <div className="rack-keys" ref={controls}>
          {pads.map(([key, quality], i) => (
            <button key={i} onClick={() => play(i)} aria-pressed={i === current && !other}>
              <kbd>{i + 1}</kbd>
              <strong>{symbol(key, quality)}</strong>
              <svg
                key={i === current && !other && painted ? 'ring' + attack : ''}
                className={i === current && !other && painted ? 'pulse' : ''}
                width="38"
                height="28"
                viewBox="0 0 38 28"
                aria-hidden
              >
                {chordShapes(key, quality)[0].frets.map((f, j) => (
                  <path key={j} d={'M' + (4 + j * 6) + ' 23 v-' + (f < 0 ? 1 : 5 + f * 5)} />
                ))}
              </svg>
              {transport.playing && i === current && <i />}
            </button>
          ))}
        </div>
        <button className="rack-shuffle" onClick={() => play(0, false, (set + 1) % sets.length)}>
          <Dices size={18} />
          {t('shuffle')}
        </button>
      </div>
      <div className="play-foot">
        <a href="#/courses/8">
          {t('triadLink')} <ArrowRight size={15} />
        </a>
      </div>
    </section>
  )
}
