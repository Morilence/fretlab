import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { CircleHelp } from 'lucide-react'
import { degrees, names, scales, spell } from './music'
import { Explanation } from './courses/Explanation'
import type { TermProps } from './courses/theoryTopics'
import './theory.css'

export function Term(props: TermProps) {
  const { t } = useTranslation('theory')
  const [open, show] = useState(false)
  return (
    <>
      <button
        type="button"
        className="theory-link"
        onClick={() => {
          props.onOpen?.()
          show(true)
        }}
      >
        {props.label ?? t(props.topic + 'Title')}
        <CircleHelp size={14} />
      </button>
      {open && createPortal(<Explanation {...props} close={() => show(false)} />, document.body)}
    </>
  )
}

const roles = [
  'rootNote',
  'minorSecond',
  'majorSecond',
  'minorThird',
  'majorThird',
  'perfectFourth',
  'diminishedFifth',
  'perfectFifth',
  'minorSixth',
  'majorSixth',
  'minorSeventh',
  'majorSeventh',
]

export function NoteLens({
  root,
  mode,
  midi,
  onOpen,
}: {
  root: number
  mode: number
  midi?: number
  onOpen: () => void
}) {
  const { t } = useTranslation('theory')
  const chord = mode >= 8 && mode <= 12
  const { steps } = scales[mode]
  const first = root >= 4 ? root + 36 : root + 48
  const tonic = names[root]
  if (midi === undefined) {
    const topic = (
      [
        'pentatonic',
        'pentatonic',
        'key',
        'key',
        'blues',
        'degree',
        'degree',
        'degree',
        'triad',
        'triad',
        'seventh',
        'seventh',
        'seventh',
        'semitone',
      ] as const
    )[mode]
    return (
      <Term
        topic={topic}
        root={root}
        onOpen={onOpen}
        label={chord ? t('breakDown') : mode === 13 ? t('oneFret') : t('why')}
        spelling={mode === 13 ? degrees.map((_, n) => names[(root + n) % 12]) : undefined}
        pitches={
          mode === 13
            ? [first, first + 1, first + 2]
            : [...steps.map((n) => first + n), ...(chord ? [] : [first + 12])]
        }
        detail={
          mode === 13
            ? t('skipNote')
            : t(chord ? 'chordIntro' : 'scaleIntro', {
                tonic,
                scale: scales[mode].name,
                notes: steps.map((n) => spell(root, n)).join(t('noteSeparator')),
              })
        }
      />
    )
  }
  const step = (midi - root) % 12
  const example = noteExample(midi, step, mode)
  const spelling = degrees.map((_, n) =>
    mode === 13 || !steps.includes(n) ? names[(root + n) % 12] : spell(root, n)
  )
  const chosen = spelling[step]
  const label =
    step === 0
      ? t(chord ? 'rootNote' : mode === 13 ? 'startingNote' : 'tonic')
      : degrees[step] + ' · ' + t(roles[step])
  const { target } = example
  const distance = target === undefined ? 0 : Math.abs(target - step)
  const hint =
    target === undefined
      ? t(example.hint)
      : t(example.hint, {
          type: t(chord ? 'chord' : 'scale'),
          direction: t(target > step ? 'up' : 'down'),
          frets: t(distance === 1 ? 'singleFret' : 'severalFrets', { number: distance }),
          note: spell(root, target % 12),
        })
  const distanceLabel = step ? t(step === 1 ? 'stepSingle' : 'stepMany', { label, number: step }) : label
  const alternate = spell(root, step)
  return (
    <Term
      topic={example.topic}
      label={target === undefined ? distanceLabel : t('outside', { label: distanceLabel })}
      root={root}
      onOpen={onOpen}
      spelling={spelling}
      detail={
        (step
          ? t(step === 1 ? 'oneStepPitch' : 'stepPitch', { tonic, number: step, chosen })
          : t('identifyRoot', { chosen, label: label.toLowerCase() })) +
        (chosen === alternate ? '' : t('spelling', { chosen, alternate, degree: degrees[step] })) +
        hint
      }
      pitches={example.pitches}
    />
  )
}

// The listening prompt and the notes it plays must describe the same movement.
function noteExample(
  midi: number,
  step: number,
  mode: number
): {
  topic: TermProps['topic']
  pitches: number[]
  hint: string
  target?: number
} {
  const base = midi - step
  const { steps } = scales[mode]
  if (!steps.includes(step)) {
    const target = [...steps, 12].reduce((a, b) => (Math.abs(b - step) < Math.abs(a - step) ? b : a))
    return { topic: 'interval', hint: 'outsideHint', target, pitches: [base, midi, base + target] }
  }
  if (step === 0)
    return { topic: 'octave', hint: 'compareOctave', pitches: [midi, midi > 69 ? midi - 12 : midi + 12] }
  if (step === 3 || step === 4)
    return { topic: 'third', hint: 'compareThirds', pitches: [base, base + 3, base, base + 4] }
  if (step === 6 && mode === 4)
    return { topic: 'blues', hint: 'passingTone', pitches: [base + 5, midi, base + 7] }
  return { topic: 'interval', hint: 'hearReturn', pitches: [base, midi, base] }
}
