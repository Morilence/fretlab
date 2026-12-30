import { i18n } from './i18n'

// Keep the fret numbers, timing and answer indexes identical across languages.
const curriculum = [
  {
    id: 'neck',
    lessons: [
      {
        id: 'strings',
        minutes: 8,
        bpm: 66,
        answer: 1,
        sections: 3,
        exercises: 3,
        steps: [[[6, 0]], [[5, 0]], [[4, 0]], [[3, 0]], [[2, 0]], [[1, 0]]],
      },
      {
        id: 'frets',
        minutes: 9,
        bpm: 72,
        answer: 2,
        sections: 3,
        exercises: 2,
        steps: [[[1, 0]], [[1, 1]], [[1, 2]], [[1, 3]], [[1, 4]], [[1, 5]]],
      },
      {
        id: 'unison',
        minutes: 8,
        bpm: 80,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [
          [[6, 5]],
          [[5, 0]],
          [[5, 5]],
          [[4, 0]],
          [[4, 5]],
          [[3, 0]],
          [[3, 4]],
          [[2, 0]],
          [[2, 5]],
          [[1, 0]],
        ],
      },
      {
        id: 'octave',
        minutes: 10,
        bpm: 70,
        answer: 2,
        sections: 3,
        exercises: 2,
        steps: [[[6, 3]], [[4, 5]], [[2, 8]], [[1, 3]], [[4, 5]], [[6, 3]]],
      },
    ],
  },
  {
    id: 'rhythm',
    lessons: [
      {
        id: 'pulse',
        minutes: 8,
        bpm: 120,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [[[5, 0]], [], [[5, 0]], [[5, 0]], [[5, 0]], [], [[5, 0]], [[5, 0]]],
      },
      {
        id: 'offbeat',
        minutes: 9,
        bpm: 112,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [
          [
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [],
          [
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [],
          [
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [],
        ],
      },
      {
        id: 'intervals',
        minutes: 10,
        bpm: 68,
        answer: 2,
        sections: 3,
        exercises: 2,
        steps: [[[5, 3]], [[5, 6]], [[5, 3]], [[5, 7]], [[5, 3]], [[5, 10]]],
      },
      {
        id: 'powerChord',
        minutes: 9,
        bpm: 76,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [
          [[6, 3]],
          [[5, 5]],
          [
            [6, 3],
            [5, 5],
          ],
          [[6, 5]],
          [[5, 7]],
          [
            [6, 5],
            [5, 7],
          ],
        ],
      },
    ],
  },
  {
    id: 'harmony',
    lessons: [
      {
        id: 'triads',
        minutes: 10,
        bpm: 72,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [
          [[4, 0]],
          [[3, 2]],
          [[1, 2]],
          [
            [4, 0],
            [3, 2],
            [2, 3],
            [1, 2],
          ],
          [[4, 0]],
          [[3, 2]],
          [[1, 1]],
          [
            [4, 0],
            [3, 2],
            [2, 3],
            [1, 1],
          ],
        ],
      },
      {
        id: 'inversions',
        minutes: 10,
        bpm: 62,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [
          [[5, 3]],
          [
            [5, 3],
            [4, 2],
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [[4, 2]],
          [
            [4, 2],
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [[6, 3]],
          [
            [6, 3],
            [5, 3],
            [4, 2],
            [3, 0],
            [2, 1],
            [1, 0],
          ],
        ],
      },
      {
        id: 'diatonic',
        minutes: 12,
        bpm: 54,
        answer: 2,
        sections: 3,
        exercises: 3,
        steps: [
          [
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [
            [3, 2],
            [2, 3],
            [1, 1],
          ],
          [
            [3, 4],
            [2, 5],
            [1, 3],
          ],
          [
            [3, 5],
            [2, 6],
            [1, 5],
          ],
          [
            [3, 7],
            [2, 8],
            [1, 7],
          ],
          [
            [3, 9],
            [2, 10],
            [1, 8],
          ],
          [
            [3, 10],
            [2, 12],
            [1, 10],
          ],
          [
            [3, 12],
            [2, 13],
            [1, 12],
          ],
        ],
      },
      {
        id: 'dominant',
        minutes: 11,
        bpm: 54,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [
          [
            [2, 0],
            [1, 1],
          ],
          [
            [2, 1],
            [1, 0],
          ],
          [],
          [
            [5, 3],
            [4, 2],
            [3, 0],
            [2, 1],
            [1, 0],
          ],
          [
            [4, 3],
            [3, 2],
            [2, 1],
            [1, 1],
          ],
          [
            [6, 3],
            [5, 2],
            [4, 0],
            [3, 0],
            [2, 0],
            [1, 1],
          ],
          [
            [5, 3],
            [4, 2],
            [3, 0],
            [2, 1],
            [1, 0],
          ],
        ],
      },
    ],
  },
  {
    id: 'scales',
    lessons: [
      {
        id: 'major',
        minutes: 10,
        bpm: 70,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [[[5, 3]], [[5, 5]], [[5, 7]], [[5, 8]], [[5, 10]], [[5, 12]], [[5, 14]], [[5, 15]]],
      },
      {
        id: 'transposition',
        minutes: 10,
        bpm: 74,
        answer: 2,
        sections: 3,
        exercises: 2,
        steps: [[[4, 2]], [[5, 3]], [[4, 0]], [[3, 0]], [[3, 4]], [[3, 0]], [[3, 2]], [[2, 3]]],
      },
      {
        id: 'pentatonic',
        minutes: 12,
        bpm: 72,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [[[4, 7]], [[3, 5]], [[3, 7]], [[2, 5]], [[2, 8]], [[1, 5]]],
      },
      {
        id: 'relative',
        minutes: 10,
        bpm: 68,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [
          [
            [5, 3],
            [3, 0],
          ],
          [[4, 2]],
          [[4, 0]],
          [[5, 3]],
          [
            [5, 0],
            [3, 0],
          ],
          [[4, 2]],
          [[4, 0]],
          [[5, 0]],
        ],
      },
    ],
  },
  {
    id: 'transcription',
    lessons: [
      {
        id: 'attacks',
        minutes: 10,
        bpm: 112,
        answer: 2,
        sections: 3,
        exercises: 2,
        steps: [[[4, 0]], [], [], [[4, 0]], [[4, 0]], [], [[4, 0]], [[4, 0]]],
      },
      {
        id: 'melody',
        minutes: 12,
        bpm: 62,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [[[3, 5]], [[3, 7]], [[3, 7]], [[3, 10]], [[3, 9]], [[3, 5]]],
      },
      {
        id: 'bass',
        minutes: 13,
        bpm: 64,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [
          [[5, 0]],
          [[2, 1]],
          [[1, 0]],
          [
            [5, 0],
            [4, 2],
            [3, 2],
            [2, 1],
            [1, 0],
          ],
          [[4, 0]],
          [[1, 2]],
          [[3, 2]],
          [
            [4, 0],
            [3, 2],
            [2, 3],
            [1, 2],
          ],
        ],
      },
      {
        id: 'twoParts',
        minutes: 15,
        bpm: 62,
        answer: 2,
        sections: 4,
        exercises: 3,
        steps: [
          [
            [5, 0],
            [2, 1],
          ],
          [[1, 0]],
          [[2, 1]],
          [[3, 2]],
          [
            [4, 0],
            [1, 1],
          ],
          [[2, 3]],
          [[3, 2]],
          [[1, 1]],
        ],
      },
    ],
  },
  {
    id: 'improvisation',
    lessons: [
      {
        id: 'callResponse',
        minutes: 10,
        bpm: 78,
        answer: 0,
        sections: 3,
        exercises: 2,
        steps: [[[4, 7]], [[3, 5]], [[3, 7]], [], [[4, 7]], [[3, 5]], [[4, 7]], []],
      },
      {
        id: 'targets',
        minutes: 12,
        bpm: 72,
        answer: 1,
        sections: 3,
        exercises: 2,
        steps: [
          [
            [5, 0],
            [3, 5],
          ],
          [[2, 5]],
          [[3, 5]],
          [],
          [
            [4, 0],
            [3, 7],
          ],
          [[2, 5]],
          [[2, 6]],
          [],
        ],
      },
      {
        id: 'expression',
        minutes: 12,
        bpm: 66,
        answer: 2,
        sections: 3,
        exercises: 2,
        steps: [[[3, 5]], [[3, 7]], [[2, 5]], [], [[3, 5]], [[3, 7]], [[4, 7]], []],
      },
      {
        id: 'solo',
        minutes: 15,
        bpm: 36,
        answer: 0,
        sections: 4,
        exercises: 3,
        steps: [
          [
            [5, 0],
            [3, 5],
          ],
          [],
          [
            [4, 0],
            [3, 7],
          ],
          [],
          [
            [6, 0],
            [2, 5],
          ],
          [],
          [
            [5, 0],
            [4, 7],
          ],
          [],
        ],
      },
    ],
  },
]

const t = i18n.getFixedT(null, 'lessons')

// Other practice rooms retain references to individual lessons. Read translated
// text on demand so a language change never replaces a playing demo.
/** @param {(typeof curriculum)[number]['lessons'][number]} data */
function lesson({ id, minutes, bpm, steps, answer, sections, exercises }) {
  return {
    minutes,
    get title() {
      return t(id + 'Title')
    },
    get intro() {
      return t(id + 'Intro')
    },
    blocks: Array.from({ length: sections }, (_, index) => ({
      get title() {
        return t(id + 'Section' + (index + 1) + 'Title')
      },
      get text() {
        return t(id + 'Section' + (index + 1) + 'Text')
      },
    })),
    demo: {
      steps,
      bpm,
      get caption() {
        return t(id + 'Caption')
      },
    },
    get practice() {
      return Array.from({ length: exercises }, (_, index) => t(id + 'Practice' + (index + 1)))
    },
    quiz: {
      answer,
      get q() {
        return t(id + 'Question')
      },
      get hint() {
        return t(id + 'Hint')
      },
      get why() {
        return t(id + 'Why')
      },
      get options() {
        return [1, 2, 3].map((n) => t(id + 'Option' + n))
      },
    },
  }
}

export const chapters = curriculum.map(({ id, lessons }) => ({
  get title() {
    return t(id + 'Title')
  },
  get intro() {
    return t(id + 'Intro')
  },
  lessons: lessons.map(lesson),
}))

export const lessons = chapters.flatMap((chapter) => chapter.lessons)
