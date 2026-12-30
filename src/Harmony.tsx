import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, RotateCcw, Volume2 } from 'lucide-react'
import { analyze, arrange, keys } from './harmonize'
import { names, strings } from './music'
import { audio } from './audio'
import { Select } from './ui'
import { Term } from './Theory'
import './harmony.css'

export type HarmonyPreferences = { enabled: boolean; tonality: number; pins: Record<number, string> }

const initial: HarmonyPreferences = { enabled: false, tonality: -1, pins: {} }

export function useHarmony(steps: number[][][], division = 2, beats = 4, defaults = initial) {
  const [preferences, restore] = useState(defaults)
  const { enabled, tonality, pins } = preferences
  const melody = useMemo(() => analyze(steps, division, beats), [steps, division, beats])
  const keyIndex = tonality < 0 ? melody.estimate : tonality
  const arrangement = useMemo(() => {
    const bars = arrange(melody.bars, keyIndex, pins)
    return {
      bars,
      chords: bars.map((c) => c?.name ?? ''),
      voicings: bars.map((c) => c?.voicing ?? []),
    }
  }, [melody, keyIndex, pins])

  return {
    ...arrangement,
    preferences,
    restore,
    enabled: enabled && melody.attacks > 0,
    setEnabled(value: boolean) {
      restore({ ...preferences, enabled: value })
    },
    melody,
    steps,
    key: keys[keyIndex],
    tonality,
    chooseKey(id: number) {
      // arrange skips out-of-key chords. Switching back restores those choices.
      restore({ ...preferences, tonality: id })
    },
    pins,
    replace(bar: number, name?: string) {
      const next = { ...pins }
      if (name) next[bar] = name
      else delete next[bar]
      restore({ ...preferences, enabled: !!name || enabled, pins: next })
    },
    reset() {
      restore(initial)
    },
  }
}

type Props = {
  model: ReturnType<typeof useHarmony>
  quarters: boolean[]
  active: number
  onSelect: (index: number) => void
  onStop: () => void
}

export default function Harmony({ model, quarters, active, onSelect, onStop }: Props) {
  const { melody, key, bars, steps, enabled } = model
  const sparse = melody.pitches.length < 3 || melody.attacks < 3
  const manual = model.tonality >= 0
  const comparing = sparse && !manual
  const current = Math.max(0, Math.floor(active / melody.slots))
  const chord = bars[current]
  const [previousKey, setPreviousKey] = useState<number>()
  const suspended = Object.values(model.pins).filter((name) => name && !key.chords.some((c) => c.name === name))
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const button = selected.current
    const container = button?.parentElement
    if (!button || !container) return
    if (
      button.offsetLeft < container.scrollLeft ||
      button.offsetLeft + button.offsetWidth > container.scrollLeft + container.clientWidth
    ) {
      container.scrollLeft = button.offsetLeft - (container.clientWidth - button.offsetWidth) / 2
    }
  }, [current, bars.length])
  // Isolate the upper voice for comparison. Recommendations still consider the entire chord.
  const first = current * melody.slots
  const top = steps
    .slice(first, first + melody.slots)
    .map((group) => Math.max(-1, ...group.map(([s, f]) => strings[s - 1] + f)))
  const held = top.map((_, i) => i % 2 === 1 && quarters[(first + i - 1) / 2] && top[i - 1] >= 0)
  const cursor = active - first - (held[active - first] ? 1 : 0)
  const focus =
    top[cursor] >= 0 ? cursor : ([0, 4].find((i) => top[i] >= 0) ?? top.findIndex((midi) => midi >= 0))
  const note = top[focus] % 12
  const noteName = (n: number) => key.chords[key.pitches.indexOf(n)]?.tones[0] ?? names[n]
  const evidence =
    melody.pitches.length < 3
      ? `只有 ${melody.pitches.length} 个音名（${melody.pitches.map(noteName).join('、')}）`
      : '只写了 ' + melody.attacks + ' 格'
  const scale = key.pitches.map((n) => 48 + n + (n < key.pitches[0] ? 12 : 0))
  const relative = key.chords[key.chords[0].name.endsWith('m') ? 2 : 5]
  const tones = chord?.notes.map((n) => 48 + n + (n < chord.notes[0] ? 12 : 0)) ?? []
  const degree = chord ? key.chords.indexOf(chord) + 1 : 0
  const diminished = chord?.degree.endsWith('°')
  const quality = diminished ? '减三和弦' : chord?.name.endsWith('m') ? '小三和弦' : '大三和弦'
  const roles = ['根音', '三音', '五音']
  const role = chord && roles[chord.notes.indexOf(note)]
  const alternatives = key.chords.filter((item) => item !== chord && !item.degree.endsWith('°'))
  const alternate = comparing
    ? (alternatives.find((item) => item.notes[role === '根音' ? 1 : 0] === note) ??
      alternatives.find((item) => item.notes.includes(note)))
    : alternatives.find((item) => item.notes.includes(note) !== !!role)
  const accents = chord?.tones.filter((_, i) => melody.bars[current].accents.has(chord.notes[i]))

  function preview(choice: NonNullable<typeof chord>, index?: number) {
    onStop()
    onSelect(index === undefined ? active : first + index)
    audio.unlock()
    const at = audio.now() + 0.04
    choice.voicing.forEach(([s, f], i) =>
      audio.note(strings[s - 1] + f, at + i * 0.034, 1.55, 0.7 / Math.sqrt(choice.voicing.length), s, 'acoustic')
    )
    if (index !== undefined) audio.note(top[index], at + 0.23, 1.35, 0.86)
  }

  return (
    <section className="tr-panel tr-harmony">
      <div className="tr-head">
        <h2>自动配和弦</h2>
        {!!melody.attacks && (
          <button
            className="tr-switch"
            title="开启后，播放和导出 TAB 都会带上和弦"
            aria-pressed={enabled}
            onClick={() => {
              onStop()
              model.setEnabled(!enabled)
            }}
          >
            随谱伴奏
            <i />
          </button>
        )}
      </div>
      {!melody.attacks ? (
        <div className="hm-empty">
          <p>先在谱上写一个音，再给它试配和弦。</p>
          <Term topic="beat" label="听听重拍在哪里" onOpen={onStop} />
        </div>
      ) : (
        <>
          <div className="hm-key">
            {comparing ? (
              <Term
                topic="key"
                label="为什么只能试配？"
                onOpen={onStop}
                detail={
                  evidence +
                  '，暂不能判断原调。同一个音能出现在很多调里。先听下面的示例，最后一个 C 回到了起点。再听自己的旋律，记下重拍的低音和每句的落音。'
                }
              />
            ) : (
              <Term
                topic="key"
                label={manual ? '手选伴奏调性' : '伴奏调性'}
                onOpen={onStop}
                root={key.pitches[0]}
                tonic={key.chords[0].tones[0]}
                pitches={scale}
                detail={
                  (sparse ? evidence + '，暂不能判断原调。这里按手选调性试配。' : '') +
                  (manual ? '' : '根据常用音、重拍和首尾低音推测。') +
                  key.label +
                  '里的七个音是 ' +
                  key.chords.map((c) => c.tones[0]).join('、') +
                  '。' +
                  relative.tones[0] +
                  (relative.name.endsWith('m') ? ' 自然小调' : ' 大调') +
                  '也用这七个音。试着把旋律分别唱到 ' +
                  key.chords[0].tones[0] +
                  ' 和 ' +
                  relative.tones[0] +
                  '，哪一个更像句尾？换调时，调内的手选和弦会保留，调外的暂用推荐和弦。'
                }
              />
            )}
            <Select
              label="伴奏调性"
              value={model.tonality + 1}
              options={[
                (sparse ? '试配 · ' : '推测 · ') + keys[melody.estimate].label,
                ...keys.map((k) => k.label),
              ]}
              onChange={(value) => {
                onStop()
                setPreviousKey(model.tonality)
                model.chooseKey(value - 1)
              }}
            />
          </div>
          {suspended.length > 0 && (
            <div className="hm-key-note">
              <span>{suspended.length} 处手选在调外，切回原调可恢复</span>
              {previousKey !== undefined && previousKey !== model.tonality && (
                <button
                  className="hm-undo"
                  onClick={() => {
                    onStop()
                    model.chooseKey(previousKey)
                    setPreviousKey(undefined)
                  }}
                >
                  <RotateCcw size={13} /> 撤销换调
                </button>
              )}
            </div>
          )}
          {bars.length > 1 && (
            <div className="hm-bars" aria-label="逐小节伴奏">
              {bars.map((item, i) => (
                <button
                  key={i}
                  aria-current={current === i ? 'step' : undefined}
                  ref={i === current ? selected : null}
                  onClick={() => {
                    onStop()
                    onSelect(i * melody.slots)
                  }}
                  aria-label={'第 ' + (i + 1) + ' 小节，' + (item?.name ?? '休止')}
                >
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  <strong>{item?.name ?? '–'}</strong>
                </button>
              ))}
            </div>
          )}
          {chord ? (
            <>
              {top.filter((midi) => midi >= 0).length > 1 && (
                <div className="hm-steps">
                  {top.map((midi, i) => (
                    <button
                      key={i}
                      disabled={midi < 0}
                      className={held[i] ? 'hm-tie' : undefined}
                      title={held[i] ? '保持前半拍的音，不再拨弦' : undefined}
                      aria-pressed={focus === i}
                      aria-label={
                        '第 ' +
                        (i + 1) +
                        ' 格' +
                        (midi >= 0
                          ? '，听 ' + noteName(midi % 12) + ' 配 ' + chord.name
                          : held[i]
                            ? '，延音'
                            : '，休止')
                      }
                      onClick={() => preview(chord, i)}
                    >
                      <small>{i % 2 ? '&' : i / 2 + 1}</small>
                      {midi >= 0 ? noteName(midi % 12) : held[i] ? '延' : '–'}
                    </button>
                  ))}
                </div>
              )}
              <div className="hm-result">
                <p>
                  {focus === 0 || focus === 4 ? '重拍的 ' : ''}
                  <b>{noteName(note)}</b> 是 {chord.name} 的{role ?? '和弦外音'}
                </p>
                <button className="tr-action" title="单独听和弦" onClick={() => preview(chord)}>
                  <Volume2 size={16} />
                  单听 {chord.name}
                </button>
              </div>
              <div className="hm-lab">
                <div className="tr-head">
                  <strong>{enabled ? '本小节 · 选用并试听' : '选和弦并开启伴奏'}</strong>
                  {model.pins[current] === chord.name && (
                    <button
                      className="hm-undo"
                      onClick={() => {
                        onStop()
                        model.replace(current)
                      }}
                    >
                      <RotateCcw size={13} />
                      恢复推荐
                    </button>
                  )}
                </div>
                <div className="hm-options">
                  {key.chords.map((candidate) => (
                    <button
                      key={candidate.name}
                      aria-label={'用 ' + candidate.name + ' 伴奏并试听'}
                      title={
                        noteName(note) +
                        ' 是' +
                        (roles[candidate.notes.indexOf(note)] ?? '和弦外音') +
                        ' · ' +
                        candidate.tones.join(' ')
                      }
                      aria-pressed={candidate === chord}
                      onClick={() => {
                        if (chord !== candidate) model.replace(current, candidate.name)
                        else if (!enabled) model.setEnabled(true)
                        preview(candidate, focus)
                      }}
                    >
                      {candidate.name}
                    </button>
                  ))}
                </div>
              </div>
              <details className="hm-details">
                <summary>
                  {chord.name} 的构成音与指法
                  <ChevronDown size={16} />
                </summary>
                <div className="hm-triad">
                  {chord.tones.map((name, i) => (
                    <button
                      key={name}
                      aria-label={'听 ' + chord.name + ' 的' + roles[i] + ' ' + name}
                      aria-current={chord.notes[i] === note ? 'true' : undefined}
                      onClick={() => {
                        onStop()
                        audio.note(tones[i], undefined, 1.4, 0.82, undefined, 'acoustic')
                      }}
                    >
                      <strong>{name}</strong>
                      <small>{roles[i]}</small>
                    </button>
                  ))}
                </div>
                <div className="hm-tone">
                  {comparing ? (
                    <Term
                      topic="root"
                      onOpen={onStop}
                      root={chord.notes[0]}
                      tonic={chord.tones[0]}
                      pitches={tones}
                      detail={
                        chord.name +
                        ' 和弦的根音是 ' +
                        chord.tones[0] +
                        '。换和弦时根音可能会变。还要结合整段旋律，才能找出调里的主音。'
                      }
                    />
                  ) : (
                    <Term
                      topic="degree"
                      label={chord.degree + ' · 第 ' + degree + ' 级'}
                      root={key.pitches[0]}
                      tonic={key.chords[0].tones[0]}
                      pitches={scale.slice(0, degree)}
                      onOpen={onStop}
                      detail={
                        key.label +
                        ' 从 ' +
                        key.chords[0].tones[0] +
                        ' 开始数，第 ' +
                        degree +
                        ' 个音是 ' +
                        chord.tones[0] +
                        '。从它开始，沿音阶隔一个取一个，就得到 ' +
                        chord.tones.join('、') +
                        '。'
                      }
                    />
                  )}
                  <Term
                    topic={diminished ? 'diminished' : 'triad'}
                    label={quality}
                    onOpen={onStop}
                    root={chord.notes[0]}
                    tonic={chord.tones[0]}
                    pitches={tones}
                    detail={
                      chord.name +
                      ' 的根音、三音、五音依次是 ' +
                      chord.tones.join('、') +
                      '。' +
                      (diminished
                        ? '° 代表减三和弦，两个相邻音之间都是三个半音。'
                        : '根音到三音相差 ' + ((chord.notes[1] - chord.notes[0] + 12) % 12) + ' 个半音。')
                    }
                  />
                </div>
                <p className="hm-description">
                  <Term
                    topic="chordTone"
                    onOpen={onStop}
                    root={chord.notes[0]}
                    tonic={chord.tones[0]}
                    pitches={tones}
                    detail={
                      '推荐时先看第 1、3 拍，再参考其他音和相邻小节。' +
                      (accents?.length
                        ? '这两拍里，' + accents.join('、') + ' 属于 ' + chord.name + '。'
                        : '这两拍上没有新弹出的 ' + chord.name + ' 和弦音。听听其余几拍，试试别的和弦。') +
                      '和弦外音也可以保留，听听它随后往哪里走。'
                    }
                  />
                  {accents?.length ? '　重拍有 ' + accents.join('、') : ''}
                  <br />
                  伴奏指法（6 → 1 弦）{' '}
                  <b>
                    {[6, 5, 4, 3, 2, 1]
                      .map((s) => chord.voicing.find(([line]) => line === s)?.[1] ?? '×')
                      .join(' · ')}
                  </b>
                </p>
                <p className="hm-tip">
                  {alternate
                    ? '试试 ' +
                      alternate.name +
                      '，听 ' +
                      noteName(note) +
                      ' 变成' +
                      (roles[alternate.notes.indexOf(note)] ?? '和弦外音') +
                      '的感觉。'
                    : '这组和弦都不含这个音。试试手选别的调，听听变化。'}
                </p>
              </details>
            </>
          ) : (
            <p className="tr-hint">第 {current + 1} 小节没有音符，伴奏在这里休息。</p>
          )}
        </>
      )}
    </section>
  )
}
