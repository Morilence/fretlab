import type { TFunction } from 'i18next'
import { names, spell, strings } from '../music'

// Lesson examples use A as their reference. Transpose the fingering and the cue together.
export function lessonPlan(t: TFunction, lesson: number, root: number, second: boolean) {
  const note = (offset: number) => spell(root, offset)
  const spot = (string: number, fret: number, beat: number, hint: string) => {
    // Keep both ends of each slide together, even when transposing across the nut.
    const shift = ((root + 9) % 12) - 6
    const s = shift === -6 && (string === 2 || string === 3) ? string : string - 1
    const shifted = fret + shift + strings[string - 1] - strings[s]
    const f = shifted < 0 ? shifted + 12 : shifted
    return { s, f, beat, hint, name: note((strings[s] + f - root) % 12) }
  }
  const tonic = names[root]
  const third = note(3)
  const fourth = note(5)
  const fifth = note(7)
  const sixth = note(8)
  switch (lesson) {
    case 14:
      return {
        prompt: t('rhythmPrompt', { third, fourth, fifth, tonic }),
        targets: [spot(4, 7, 4, t('rhythmHint', { tonic }))],
      }
    case 15:
      return {
        prompt: t('endPrompt', { seventh: note(10), fifth, fourth, third, tonic }),
        targets: [spot(5, 3, 4, t('majorEnd', { third })), spot(5, 0, 4, t('minorEnd', { tonic }))],
      }
    case 20:
      return {
        prompt: t('answerPrompt', { tonic, third, fourth }),
        targets: [spot(3, 7, 3, t('ask', { fourth })), spot(4, 7, 3, t('resolve', { tonic }))],
      }
    case 21:
      return {
        prompt: second
          ? t('halfStep', { tonic, fifth, fourth, sixth })
          : t('wholeStep', { tonic, third, fourth }),
        rounds: [`${third} → ${fourth}`, `${fifth} → ${sixth}`],
        targets: second
          ? [
              spot(2, 5, 4, t('halfStepStart', { fifth, tonic, fourth, sixth })),
              spot(2, 6, 1, t('halfStepEnd', { sixth, fourth })),
            ]
          : [
              spot(3, 5, 1, t('wholeStepStart', { third, tonic })),
              spot(3, 7, 1, t('wholeStepEnd', { fourth })),
            ],
      }
    case 23:
      return {
        prompt: t('soloPrompt', { third, fourth, fifth, tonic }),
        targets: [
          spot(3, 5, 1, t('soloOne', { tonic })),
          spot(3, 7, 1, t('soloTwo', { fourth })),
          spot(2, 5, 1, t('soloThree', { fifth })),
          spot(4, 7, 1, t('soloFour', { tonic })),
        ],
      }
  }
}
