import { useContext, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Guitar, Languages, Menu, Volume1, Volume2, VolumeX, X, Zap } from 'lucide-react'
import { languages, setLanguage } from './i18n'
import { audio, type GuitarKind } from './audio'
import { GuitarContext, strings, useSaved } from './music'
import { PlayIcon } from './ui'

export const pages = ['home', 'courses', 'ear', 'jam', 'tab', 'tools']

function LanguagePicker() {
  const { t, i18n } = useTranslation()
  return (
    <label className="language-picker row" title={t('language')}>
      <Languages size={17} />
      {languages.find((item) => item.code === i18n.language)?.short}
      <select value={i18n.language} aria-label={t('language')} onChange={(e) => setLanguage(e.target.value)}>
        {languages.map(({ code, name }) => (
          <option key={code} lang={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Brand() {
  const { t } = useTranslation()
  return (
    <a href="#/home" className="brand" aria-label={t('homeTitle')}>
      <svg width="37" height="40" viewBox="0 0 40 40" fill="none" aria-hidden>
        <path d="M3 10Q6 2 23 2Q41 2 38 14Q36 26 26 36Q21 41 15 35Q1 22 3 10Z" fill="currentColor" />
        <path d="M11 15v4m6-9v15m6-12v9m6-8v3" stroke="#111" strokeWidth="3.3" strokeLinecap="round" />
      </svg>
      <strong>
        Fret<span>Lab</span>
      </strong>
    </a>
  )
}

function GuitarPicker({
  open,
  toggle,
  change,
}: {
  open: boolean
  toggle: () => void
  change: (kind: GuitarKind) => void
}) {
  const { t } = useTranslation()
  const guitar = useContext(GuitarContext)
  const [drive, setDrive] = useSaved('drive', 65)
  const [sustain, setSustain] = useSaved('sustain', 5.5)
  const [preview, setPreview] = useState<AudioBufferSourceNode>()
  useEffect(() => {
    audio.setGuitar(guitar, drive / 100, sustain)
  }, [guitar, drive, sustain])

  function listen() {
    if (preview) {
      audio.release(preview)
      return
    }
    const source = audio.pluck(strings[4], 5)
    setPreview(source)
    source.addEventListener('ended', () => setPreview(undefined))
  }

  return (
    <div className="guitar-picker">
      <button className="guitar-choice row" aria-expanded={open} onClick={toggle} title={t('sound')}>
        {guitar === 'electric' ? <Zap /> : <Guitar />}
        {guitar === 'electric' ? t('electric') : t('acoustic')}
        <ChevronDown />
      </button>
      {open && (
        <div className="guitar-menu panel">
          <div className="seg">
            <button
              className={guitar === 'acoustic' ? 'on' : ''}
              aria-pressed={guitar === 'acoustic'}
              onClick={() => change('acoustic')}
            >
              <Guitar />
              {t('acoustic')}
            </button>
            <button
              className={guitar === 'electric' ? 'on' : ''}
              aria-pressed={guitar === 'electric'}
              onClick={() => change('electric')}
            >
              <Zap />
              {t('electric')}
            </button>
          </div>
          {guitar === 'electric' && (
            <>
              <label>
                {t('drive')}
                <input
                  aria-label={t('drive')}
                  type="range"
                  min="0"
                  max="100"
                  value={drive}
                  onChange={(e) => setDrive(e.target.valueAsNumber)}
                />
                <output>{drive}%</output>
              </label>
              <label title={t('sustainHelp')}>
                {t('sustain')}
                <input
                  aria-label={t('sustain')}
                  type="range"
                  min="1"
                  max="7"
                  step="0.5"
                  value={sustain}
                  onChange={(e) => setSustain(e.target.valueAsNumber)}
                />
                <output>{t('seconds', { n: sustain.toFixed(1) })}</output>
              </label>
            </>
          )}
          <div className="row spaced">
            <span className="muted">{t('openA')}</span>
            <button className="outline" onClick={listen}>
              <PlayIcon active={!!preview} />
              {preview ? t('stop') : t('preview')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Header({
  page,
  changeGuitar,
}: {
  page: string
  changeGuitar: (kind: GuitarKind) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [volume, setVolume] = useSaved('volume', 0.8)
  const [audible, rememberVolume] = useSaved('audible', 0.8)
  const [popup, toggle] = useState<'volume' | 'guitar' | false>(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const dismiss = () => {
      setOpen(false)
      toggle(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    window.addEventListener('hashchange', dismiss)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('hashchange', dismiss)
      window.removeEventListener('keydown', escape)
    }
  }, [])
  useEffect(() => {
    audio.setVolume(volume)
    if (volume) rememberVolume(volume)
    const set = (e: Event) => {
      if (e.target instanceof HTMLAudioElement) e.target.volume = volume
    }
    document.querySelectorAll('audio').forEach((el) => (el.volume = volume))
    document.addEventListener('play', set, true)
    return () => document.removeEventListener('play', set, true)
  }, [volume, rememberVolume])
  useEffect(() => {
    function outside(e: MouseEvent) {
      if (
        ref.current &&
        (!e.composedPath().includes(ref.current) ||
          (e.target instanceof Element && e.target.closest('.language-picker')))
      ) {
        toggle(false)
        setOpen(false)
      }
    }
    document.addEventListener('click', outside)
    return () => document.removeEventListener('click', outside)
  }, [])
  const Icon = !volume ? VolumeX : volume < 0.5 ? Volume1 : Volume2
  return (
    <header>
      <div ref={ref} className="wrap heading row spaced">
        <Brand />
        <nav className={open ? 'open' : ''}>
          {pages.map((id) => (
            <a
              key={id}
              href={'#/' + id}
              className={page === id ? 'active' : ''}
              onClick={() => {
                setOpen(false)
                toggle(false)
              }}
            >
              {t(id)}
            </a>
          ))}
        </nav>
        <div className="row head-actions">
          <LanguagePicker />
          <GuitarPicker
            open={popup === 'guitar'}
            toggle={() => {
              toggle(popup === 'guitar' ? false : 'guitar')
              setOpen(false)
            }}
            change={changeGuitar}
          />
          <button
            className="icon volume"
            aria-label={t('volumeOptions')}
            onClick={() => {
              toggle(popup === 'volume' ? false : 'volume')
              setOpen(false)
            }}
          >
            <Icon size={22} />
          </button>
          {popup === 'volume' && (
            <div className="vol-box row panel">
              <button
                className="icon"
                aria-label={volume ? t('mute') : t('unmute')}
                onClick={() => setVolume(volume ? 0 : audible)}
              >
                <Icon size={19} />
              </button>
              <input
                aria-label={t('volume')}
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(+e.target.value)}
              />
              <small>{Math.round(volume * 100)}%</small>
            </div>
          )}
          <button
            className="icon menu"
            aria-label={t('menu')}
            onClick={() => {
              setOpen(!open)
              toggle(false)
            }}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  )
}
