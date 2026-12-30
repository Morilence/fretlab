import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { basic, comparePitches, useExerciseText, type Exercise } from './exercise'
import type { Step } from './draft'
export function CheckExercise({
  steps,
  exercise,
  locate,
}: {
  steps: Step[]
  exercise: Exercise
  locate: (i: number) => void
}) {
  const { t } = useTranslation('tab')
  const { name } = useExerciseText(exercise)
  const [checked, setChecked] = useState(false)
  const [reveal, setReveal] = useState(false)
  const missed: { index: number; detail: string }[] = []
  let total = 0
  let wrongPitch = false
  const numbered = (i: number) =>
    steps.length > 8
      ? t('barSlot', { bar: Math.floor(i / 8) + 1, slot: (i % 8) + 1 })
      : t('slot', { slot: i + 1 })
  steps.forEach((step, i) => {
    const { expected, pitches, same } = comparePitches(exercise, step, i)
    if (expected.length) total++
    if (!same) {
      const diff = pitches.length - expected.length
      let detail =
        diff === 0
          ? t('pitchMismatch')
          : diff > 0
            ? t('extraNotes', { count: diff })
            : t('missingNotes', { count: -diff })
      if (!diff && pitches.length === 1) {
        const offset = pitches[0] - expected[0]
        detail = t(offset > 0 ? 'sharp' : 'flat', { count: Math.abs(offset) })
        wrongPitch = true
      }
      missed.push({ index: i, detail })
    }
  })
  return (
    <div className="tr-challenge">
      <div className="tr-head">
        <div>
          <strong>
            {name} · {exercise.bpm} BPM
          </strong>
          <p>
            {t('checkHint')}
            {steps.length > 8 ? t('checkBoth') : ''}
          </p>
        </div>
        <div className="tr-group">
          <button className="tr-action tr-primary" onClick={() => setChecked(!checked)}>
            {checked ? t('hideResults') : steps.length > 8 ? t('checkTwo') : t('checkOne')}
          </button>
          <button className="tr-action" onClick={() => setReveal(!reveal)}>
            {reveal ? t('hideFrets') : t('showFrets')}
          </button>
        </div>
      </div>
      {checked &&
        (missed.length ? (
          <div className="tr-corrections">
            <p role="status">
              <strong>{t('fixSlots', { count: missed.length })}</strong> {t('compareHint')}
              {wrongPitch && t('higherHint')}
            </p>
            {missed.map(({ index, detail }) => (
              <button key={index} className="tr-action" onClick={() => locate(index)}>
                {numbered(index)} · {detail}
              </button>
            ))}
          </div>
        ) : (
          <p role="status">
            <strong>
              {exercise === basic ? t('correct') : t('correctOnsets')} {total} / {total}
            </strong>
            {'　'}
            {exercise.lesson === 19 ? t('tryChords') : t('tryAgain')}
            {exercise.lesson !== undefined && (
              <a className="text-link" href={'#/courses/' + exercise.lesson + '?quiz=1'}>
                {t('backQuiz')} →
              </a>
            )}
          </p>
        ))}
      {reveal &&
        (exercise === basic ? (
          <p>
            {t('secondString')}　<b>{exercise.groups.map((g) => g[0][1]).join('　')}</b>
          </p>
        ) : (
          <div className="tr-answers">
            {exercise.groups.map(
              (group, i) =>
                group.length > 0 && (
                  <p key={i}>
                    <strong>{numbered(i)}</strong>　
                    {group.map(([s, f]) => t('stringFret', { string: s, fret: f })).join(t('separator'))}
                  </p>
                )
            )}
            <p>
              {exercise.stride === 2
                ? t('sustainHint') + (exercise.lesson === 17 ? t('finalRest') : '')
                : t('otherRests')}
            </p>
          </div>
        ))}
    </div>
  )
}
