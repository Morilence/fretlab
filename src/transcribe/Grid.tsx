import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Delete, Plus } from 'lucide-react'
import { audio } from '../audio'
import { Term } from '../Theory'
import { emptyBar, strings, tuning } from './draft'
import type { Editor } from './useEditor'

export function AutoAdvance({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { stride, advance, setAdvance, setAtEnd } = editor.score
  return (
    <button
      aria-pressed={advance}
      className="tr-switch"
      onClick={() => {
        setAdvance(!advance)
        setAtEnd(false)
      }}
    >
      {stride === 2 ? t('advanceBeat') : t('advance')}
      <i />
    </button>
  )
}

export function BarPager({ editor, children }: { editor: Editor; children?: ReactNode }) {
  const { t } = useTranslation('tab')
  const { steps, setCursor, setAtEnd } = editor.score
  const { bar, first, playing, select } = editor.playback
  const locked = !editor.playView && playing !== null
  function move(position: number) {
    if (editor.playView) select(position)
    else {
      setCursor(position)
      setAtEnd(false)
    }
  }
  return (
    <div className="tr-pager">
      <button aria-label={t('previous')} disabled={!bar || locked} onClick={() => move(first - 8)}>
        <ChevronLeft size={18} />
      </button>
      <span>
        {t('barCount', { bar: bar + 1, total: steps.length / 8 })}
        {children}
      </span>
      <button
        aria-label={t('next')}
        disabled={first + 8 >= steps.length || locked}
        onClick={() => move(first + 8)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  )
}

function Sheet({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { edit, chooseFret } = editor
  const { practicing, stride, steps, bpm, quarters, cursor, setCursor, row, setRow, setAtEnd } = editor.score
  const { measure, current, first, playing, rate, select, stopTab, stopAll } = editor.playback
  function moveOnSheet(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      if (playing === null && steps[cursor][row] !== null) chooseFret(null)
      return
    }
    const column = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const line = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    if (!column && !line) return
    e.preventDefault()
    const position = cursor + column
    const nextRow = row + line
    if (position < 0 || position >= steps.length || nextRow < 0 || nextRow >= strings.length) return
    select(position)
    setRow(nextRow)
    e.currentTarget.querySelectorAll('button')[(position % 8) * strings.length + nextRow].focus()
  }
  return (
    <div className="tr-sheet">
      <div className="tr-head">
        <BarPager editor={editor} />
        {practicing ? (
          <Term
            topic="subdivision"
            label={t('halfSlots')}
            onOpen={stopAll}
            detail={stride === 2 ? t('onBeatHint') : t('halfHint')}
          />
        ) : (
          <button
            className="tr-add"
            onClick={() => edit([...steps, ...emptyBar()], steps.length)}
            disabled={playing !== null}
          >
            <Plus size={15} /> {t('addBar')}
          </button>
        )}
      </div>
      <div className="tr-tab" role="group" aria-label={t('gridHint')} onKeyDown={moveOnSheet}>
        <div className="tr-labels">
          <span>4/4</span>
          {strings.map((s, i) => (
            <span key={s}>
              {i + 1} <b>{s}</b>
            </span>
          ))}
        </div>
        {measure.map((step, i) => {
          const held = i % 2 && quarters[(first + i - 1) / 2] ? measure[i - 1] : undefined
          const duration = (quarters[Math.floor((first + i) / 2)] ? 60 : 30) / bpm / rate
          return (
            <div key={i} className={current === first + i ? 'tr-column tr-selected' : 'tr-column'}>
              <span>{i % 2 ? (held?.some((f) => f !== null) ? t('hold') : '&') : i / 2 + 1}</span>
              {step.map((fret, s) => (
                <button
                  key={s}
                  tabIndex={cursor % 8 === i && row === s ? 0 : -1}
                  aria-label={t('cell', {
                    string: s + 1,
                    slot: i + 1,
                    value: fret !== null ? t('fret', { fret }) : held?.[s] != null ? t('held') : t('blank'),
                  })}
                  aria-pressed={playing === null && current === first + i && row === s}
                  className={fret === null ? '' : 'tr-filled'}
                  style={{ '--tr-size': (s + 3) / 3 + 'px' } as React.CSSProperties}
                  onClick={() => {
                    stopTab()
                    setAtEnd(false)
                    setCursor(first + i)
                    setRow(s)
                    if (fret !== null) {
                      audio.unlock()
                      audio.note(tuning[s] + fret, undefined, duration, undefined, s + 1)
                    }
                  }}
                >
                  <span>
                    {fret ??
                      (held?.[s] != null ? (
                        <i className="tr-hold" />
                      ) : current === first + i && row === s && playing === null ? (
                        '+'
                      ) : (
                        ''
                      ))}
                  </span>
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Keypad({ editor }: { editor: Editor }) {
  const { t } = useTranslation('tab')
  const { chooseFret } = editor
  const { practicing, steps, cursor, row, atEnd, hasNotes } = editor.score
  const { playing } = editor.playback
  const [fretKey, setFretKey] = useState(0)
  return (
    <div className="tr-keypad">
      <div className="tr-head">
        <strong>
          {t('string', { string: row + 1 })} ·{' '}
          {atEnd && !practicing ? t('nextBarSlot') : t('slot', { slot: (cursor % 8) + 1 })}
        </strong>
        <AutoAdvance editor={editor} />
      </div>
      <div
        className="tr-keys"
        role="group"
        aria-label={t('keypadHint')}
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey || !e.key.startsWith('Arrow')) return
          e.preventDefault()
          const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length
          const up = e.key === 'ArrowUp'
          const left = e.key === 'ArrowLeft'
          const step = up || e.key === 'ArrowDown' ? columns : 1
          e.currentTarget.querySelectorAll('button')[fretKey + (up || left ? -step : step)]?.focus()
        }}
      >
        {Array.from({ length: 25 }, (_, fret) => (
          <button
            key={fret}
            tabIndex={fretKey === fret ? 0 : -1}
            onFocus={() => setFretKey(fret)}
            aria-pressed={!atEnd && steps[cursor][row] === fret}
            disabled={playing !== null || (practicing && atEnd)}
            onClick={() => chooseFret(fret)}
          >
            {fret}
          </button>
        ))}
      </div>
      {hasNotes && (
        <button
          className="tr-action tr-erase"
          onClick={() => chooseFret(null)}
          disabled={steps[cursor][row] === null || playing !== null}
        >
          <Delete size={16} /> {atEnd ? t('eraseLast') : t('erase')}
        </button>
      )}
    </div>
  )
}

export function Grid({ editor }: { editor: Editor }) {
  return (
    <div className="tr-workspace">
      <Sheet editor={editor} />
      <Keypad editor={editor} />
    </div>
  )
}
