import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, BookOpen, CircleHelp, Volume2 } from 'lucide-react'
import { audio } from './audio'
import { degrees, names, scales, spell, strum, useTransport } from './music'
import { Modal, PlayIcon } from './ui'
import './theory.css'

const topics = {
  degree: [
    '级数',
    '把调里的主音记成 1，沿大调音阶数到 4 就是四级。数字前的 ♭ 表示比大调同级低半音，在同一根弦上就是低一品。和弦用罗马数字标根音的位置，像 C 大调的 IV 就是从第四个音 F 搭出的 F 大和弦。',
    10,
    [0, 2, 4, 5],
  ],
  triad: [
    '三和弦',
    '从根音往上隔一个音取一个，得到根音、三音和五音。大三和弦用 1、3、5，小三和弦把中间的 3 降低半音（同弦低一品）。吉他扫过六根弦时，有些音会在不同八度重复。',
    8,
    [0, 4, 7],
  ],
  third: [
    '大三度与小三度',
    '在同一根弦，从起点往右走三品是小三度，走四品是大三度。保留根音和五音，只把三音挪一品，就能听出大小和弦的区别。',
    8,
    [0, 3, 0, 4],
  ],
  seventh: [
    '七和弦',
    '给三和弦再添一个七音。属七和弦用 1、3、5、♭7，记作根音加 7。比如 E7 的四个音是 E、G♯、B、D，试试弹完接 Am。大七和弦则用 1、3、5、7。',
    11,
    [0, 4, 7, 10],
  ],
  diminished: [
    '减三和弦 °',
    '两个小三度叠在一起，从根音起分别相距 0、3、6 品，写成 1、♭3、♭5。比如 F♯° 是 F♯、A、C。把 F♯ 升半音到 G，听听紧张感如何变化。',
    10,
    [0, 3, 6],
  ],
  blues: [
    '蓝调音 ♭5',
    '给小调五声音阶加一个过渡音。把 5 降半音就到了 ♭5，它刚好在 4 和 5 之间。试着轻轻带过它，再停在 5 上。',
    14,
    [0, 5, 6, 7],
  ],
  pentatonic: [
    '五声音阶',
    '一个八度内只挑五个不同的音。小调五声音阶用 1、♭3、4、5、♭7，大调用 1、2、3、5、6。试着只挑三个音，最后停在 1 上。',
    14,
    [0, 3, 5, 7, 10, 12],
  ],
  interval: [
    '音程',
    '两个音高之间的距离叫音程。换把位也能保持这个距离。在同一根弦上把两个手指一起右移两品，音变高了，间距和听感的关系还在。',
    6,
    [0, 7, 2, 9],
  ],
  beat: [
    '拍子与重拍',
    '先用脚打出均匀的拍子。4/4 拍每小节数四下，第一下是强拍，第三下次强。听到第一个重音就从 1 重新数。',
    4,
    [],
  ],
  subdivision: [
    '一拍怎么分',
    '把一拍对半分，就能在一拍里弹两个等长的八分音符。脚踩在数字上，嘴里数「1 和 2 和 3 和 4 和」。试着只在「和」上拨弦。',
    5,
    [],
  ],
  tempo: [
    '速度 BPM',
    'BPM 是每分钟的拍数。60 BPM 时一秒一拍，120 BPM 时一秒两拍。按同样的拍速，每拍弹两下，手会快一倍，脚下的拍子不变。',
    4,
    [],
  ],
  tuning: [
    '标准调弦',
    '从最粗的 6 弦到最细的 1 弦，空弦依次是 E、A、D、G、B、E。相邻两弦通常相差五个半音，只有 3 弦到 2 弦差四个。100 音分等于一品的音高差。',
    0,
    [0, 5, 10, 15, 19, 24],
  ],
  key: [
    '调性',
    '听一段旋律，哪个音最像一句话的句号？这个听起来最安定的中心音叫主音。让主音换个位置，同时保持各音之间的距离，就是移调。',
    13,
    [0, 2, 4, 7, 12],
  ],
  chordTone: [
    '和弦音',
    '当前和弦里本来就有的音，叫和弦音。比如 C 和弦里的 C、E、G。先在换和弦的那一拍落到其中一个音，再用附近的音把两次落点连起来。',
    21,
    [0, 4, 7],
  ],
  root: [
    '根音与主音',
    '为和弦命名的音叫根音，整段音乐的调性中心叫主音。比如 C 大调里弹 G 和弦，主音仍是 C，这个和弦的根音是 G。换个低音，和弦的根音也可能不变。',
    9,
    [0, 4, 7, 12],
  ],
  semitone: [
    '一品与半音',
    '同一根弦上，每往琴桥方向走一品，音高升一个半音。两个半音就是一个全音。自然音里 E 到 F、B 到 C 只隔一品。',
    1,
    [0, 1, 2],
  ],
  octave: [
    '八度',
    '同一根弦上往右走 12 品，就会遇到同名的高八度音。它振动得快一倍，听着更高，旋律里的作用却很相似。',
    3,
    [0, 12],
  ],
} as const
type Props = {
  topic: keyof typeof topics
  label?: string
  root?: number
  detail?: string
  pitches?: number[]
  onOpen?: () => void
  tonic?: string
  together?: boolean
  spelling?: string[]
}
export function Term(props: Props) {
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
        {props.label ?? topics[props.topic][0]}
        <CircleHelp size={14} />
      </button>
      {open && createPortal(<Explanation {...props} close={() => show(false)} />, document.body)}
    </>
  )
}

function Explanation({
  topic,
  root = 0,
  tonic = names[root],
  detail,
  pitches,
  together,
  spelling,
  close,
}: Props & { close: () => void }) {
  const [title, description, lesson, example] = topics[topic]
  const t = useTransport()
  const tuning = topic === 'tuning'
  const notes = pitches ?? example.map((n) => n + (tuning ? 40 : 48 + root))
  const rhythm = !notes.length
  const grid = topic === 'subdivision' ? ['1', '和', '2', '和', '3', '和', '4', '和'] : ['1', '2', '3', '4']
  const [fast, setFast] = useState(false)
  const chord =
    together ?? (notes.length >= 3 && ['triad', 'seventh', 'chordTone', 'diminished'].includes(topic))
  const count = rhythm ? grid.length : notes.length
  const seconds = rhythm ? ((fast ? 0.5 : 1) * 4) / count : 0.52
  function play(i: number, time: number) {
    if (rhythm)
      audio.drum(i === 0 ? 'accent' : grid[i] === '和' ? 'hat' : 'click', time, grid[i] === '和' ? 0.36 : 0.8)
    else audio.note(notes[i], time, 0.58)
  }
  return (
    <Modal title={title} close={close}>
      <div className="theory-lesson">
        {detail && <p className="theory-now">{detail}</p>}
        <p>{description}</p>
        <div className="theory-demo">
          <div className="row spaced">
            <strong>
              {rhythm ? '跟着重音数拍' : tuning ? '从粗弦到细弦' : pitches ? '听一听这组音' : '试一试'}
            </strong>
            <small>{rhythm ? (fast ? '120' : '60') + ' BPM' : tuning ? '标准调弦' : '点一下，单独听'}</small>
          </div>
          <div className="theory-pitches">
            {Array.from({ length: count }, (_, i) => {
              const step = (notes[i] - root + 12) % 12
              return (
                <button
                  key={i}
                  className={t.pos === i ? 'sounding' : ''}
                  onClick={() => {
                    t.stop()
                    play(i, audio.now() + 0.02)
                  }}
                >
                  <b>
                    {rhythm
                      ? grid[i]
                      : tuning
                        ? names[notes[i] % 12]
                        : (spelling?.[step] ?? spell(root, step, tonic))}
                  </b>
                  {!rhythm && <small>{tuning ? 6 - i + ' 弦' : degrees[step]}</small>}
                </button>
              )
            })}
          </div>
          <div className="row">
            <button
              className="primary"
              onClick={() =>
                t.playing
                  ? t.stop()
                  : t.start(count * (rhythm ? 2 : 1), seconds, (i, time) => play(i % count, time))
              }
            >
              <PlayIcon active={t.playing} />
              {t.playing ? '停止' : rhythm ? '听两小节' : '依次听'}
            </button>
            {rhythm ? (
              <button
                className="outline"
                onClick={() => {
                  t.stop()
                  setFast(!fast)
                }}
              >
                换成 {fast ? 60 : 120} BPM
              </button>
            ) : (
              chord && (
                <button
                  className="outline"
                  onClick={() => {
                    t.stop()
                    strum(notes)
                  }}
                >
                  <Volume2 size={16} />
                  一起听
                </button>
              )
            )}
          </div>
        </div>
        <a className="text-link row" href={'#/courses/' + lesson} onClick={close}>
          <BookOpen size={16} />
          接着练 · 第 {lesson + 1} 课<ArrowUpRight size={15} />
        </a>
      </div>
    </Modal>
  )
}

const roles = [
  '根音',
  '小二度',
  '大二度',
  '小三度',
  '大三度',
  '纯四度',
  '减五度',
  '纯五度',
  '小六度',
  '大六度',
  '小七度',
  '大七度',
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
        label={chord ? '拆开和弦' : mode === 13 ? '一品有多远' : '为什么选这些音'}
        spelling={mode === 13 ? degrees.map((_, n) => names[(root + n) % 12]) : undefined}
        pitches={
          mode === 13
            ? [first, first + 1, first + 2]
            : [...steps.map((n) => first + n), ...(chord ? [] : [first + 12])]
        }
        detail={
          mode === 13
            ? '在同一弦上连续弹三个品位，再试着跳过中间那个音。'
            : tonic +
              ' ' +
              scales[mode].name +
              '用到 ' +
              steps.map((n) => spell(root, n)).join('、') +
              '。绿色的 ' +
              tonic +
              ' 是起点。' +
              (chord ? '先逐个听，再一起听。' : '试着唱到高八度的 ' + tonic + '。')
        }
      />
    )
  }
  const step = (midi - root) % 12
  const included = steps.includes(step)
  const nearby = steps.concat(12).reduce((a, b) => (Math.abs(b - step) < Math.abs(a - step) ? b : a))
  const spelling = degrees.map((_, n) =>
    mode === 13 || !steps.includes(n) ? names[(root + n) % 12] : spell(root, n)
  )
  const chosen = spelling[step]
  const label =
    step === 0 ? (chord ? '根音' : mode === 13 ? '起点' : '主音') : degrees[step] + ' · ' + roles[step]
  const direction = nearby > step ? '高' : '低'
  const base = midi - step
  const hint = !included
    ? '这个音在当前' +
      (chord ? '和弦' : '音阶') +
      '外。往' +
      direction +
      '音方向走 ' +
      Math.abs(nearby - step) +
      ' 品，到 ' +
      spell(root, nearby % 12) +
      '，听听落稳的感觉。'
    : step === 0
      ? '试试用它结束一句，再比较高低两个八度。'
      : step === 3 || step === 4
        ? '只差半音（同弦一品），听听小三度和大三度有什么不同。'
        : step === 6 && mode === 4
          ? '试着从 4 经过它，再向上走一品到 5。'
          : '先听起点，再听刚弹的音，最后回到起点。'
  return (
    <Term
      topic={
        step === 0
          ? 'octave'
          : !included
            ? 'interval'
            : [3, 4].includes(step)
              ? 'third'
              : step === 6 && mode === 4
                ? 'blues'
                : 'interval'
      }
      label={(included ? '' : '外音 · ') + label + (step ? ' · ' + step + ' 半音' : '')}
      root={root}
      onOpen={onOpen}
      spelling={spelling}
      detail={
        (step
          ? '从 ' + tonic + ' 往上走 ' + step + ' 个半音，就到了 ' + chosen + '。'
          : chosen + ' 是这里的' + label + '。') +
        (chosen === spell(root, step)
          ? ''
          : chosen + ' 和 ' + spell(root, step) + ' 同音，这里按级数写成 ' + degrees[step] + '。') +
        hint
      }
      pitches={
        !included
          ? [base, midi, base + nearby]
          : step === 0
            ? [midi, midi > 69 ? midi - 12 : midi + 12]
            : [3, 4].includes(step)
              ? [base, base + 3, base, base + 4]
              : step === 6 && mode === 4
                ? [base + 5, midi, base + 7]
                : [base, midi, base]
      }
    />
  )
}
