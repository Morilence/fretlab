import { useState } from 'react'
import { audio } from './audio'
import { strings as tuning } from './music'
import Harmony from './Harmony'
import { basic, dictation } from './transcribe/exercise'
import { CheckExercise } from './transcribe/CheckExercise'
import { Header } from './transcribe/Header'
import { SourcePlayer } from './transcribe/SourcePlayer'
import { ChangesModal, ConfirmClear } from './transcribe/ConfirmChanges'
import { Review, ReviewNotice } from './transcribe/Preview'
import { Toolbar } from './transcribe/Toolbar'
import { Grid } from './transcribe/Grid'
import { Performance } from './transcribe/Performance'
import { Duration } from './transcribe/Duration'
import { Footer } from './transcribe/Footer'
import { useEditor, type SessionProps } from './transcribe/useEditor'
import './transcribe.css'

export default function Transcribe({
  lesson,
  echo,
  importing,
}: {
  lesson?: number
  echo: string | null
  importing: boolean
}) {
  const [exercise] = useState(() => dictation(lesson, echo))
  const [mode, setMode] = useState<'course' | 'draft' | 'practice'>(exercise === basic ? 'draft' : 'course')
  return (
    <div className="tr-studio">
      {/* Don't decode a personal recording on a lesson link. Once opened, keep its undo history. */}
      {mode !== 'course' && (
        <div className="tr-session" hidden={mode !== 'draft'}>
          <Session
            importing={importing}
            visible={mode === 'draft'}
            course={exercise !== basic}
            switchMode={() => setMode('practice')}
          />
        </div>
      )}
      {mode !== 'draft' && (
        <Session exercise={exercise} course={exercise !== basic} switchMode={() => setMode('draft')} />
      )}
    </div>
  )
}

function Session(props: SessionProps) {
  const editor = useEditor(props)
  const { visible, sourceOpen, studio, playView, setPerforming, setRecord, arranging } = editor
  const { exercise, reviewing, steps, tab, setCursor, setAtEnd, setRow, harmony, quarters, hasNotes } =
    editor.score
  const { stopAll, current, select } = editor.playback
  return (
    <>
      <Header editor={editor} />
      <SourcePlayer editor={editor} />
      <ChangesModal editor={editor} />
      <section className="tr-panel tr-editor" ref={studio} hidden={sourceOpen}>
        <Review editor={editor} />
        <Toolbar editor={editor} />
        <ReviewNotice editor={editor} />
        <ConfirmClear editor={editor} />

        {visible && !sourceOpen && (playView ? <Performance editor={editor} /> : <Grid editor={editor} />)}
        <Duration editor={editor} />
        {exercise && !reviewing && !(exercise.echo && playView) && (
          <CheckExercise
            steps={steps}
            exercise={exercise}
            locate={(i) => {
              stopAll()
              audio.unlock()
              const at = audio.now() + 0.04
              for (const [pass, group] of [tab[i], exercise.groups[i]].entries()) {
                group.forEach(([s, f]) =>
                  audio.note(tuning[s - 1] + f, at + pass * 0.85, 0.73, 0.8 / Math.sqrt(group.length), s)
                )
              }
              setCursor(i)
              setAtEnd(false)
              const line = steps[i].findIndex(
                (f, s) =>
                  f !== null && !exercise.groups[i].some(([string, fret]) => string === s + 1 && f === fret)
              )
              setRow(line >= 0 ? line : exercise.groups[i].find(([s]) => steps[i][s - 1] === null)![0] - 1)
              setPerforming(false)
              setRecord(false)
              requestAnimationFrame(() =>
                studio.current?.querySelector('.tr-sheet')?.scrollIntoView({ block: 'center' })
              )
            }}
          />
        )}
        <Footer editor={editor} />
      </section>
      {visible && !sourceOpen && hasNotes && arranging && (
        <Harmony
          model={harmony}
          quarters={quarters}
          active={current}
          onSelect={(i) => select(i)}
          onStop={stopAll}
        />
      )}
    </>
  )
}
