import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { audio } from '../audio'
import { names, scales, spell, strings, strum, touchPractice, useSaved, useTransport } from '../music'
import type { Spot } from '../Board'
import { accompany, chordProgression, grooves, lessons, roles } from './grooves'
import { lessonPlan } from './lessonPlan'

export type Take = { tick: number; spot: Spot }[]
type Pick = { spot: Spot; bar: number; step: number }
type Solos = Record<string, { take: Take; undo?: Take }>
type Pass = 'backing' | 'record' | 'replay'

export function useJamSession(lesson?: number) {
  const { t } = useTranslation('jam')
  const standalone = lesson === undefined
  const [preset, choose] = useSaved('jamPreset', 0, standalone)
  const custom = lesson === undefined ? undefined : lessons[lesson]
  const styles = custom ? [custom, ...grooves.slice(1)] : grooves
  const g = styles[preset]
  const track = !standalone && preset === 0 ? 'lesson' + lesson : preset
  const [root, setRoot] = useSaved('jamRoot', g.root, standalone)
  const [bpm, setBpm] = useSaved('jamBpm', g.bpm, standalone)
  const [mix, setMix] = useSaved('mix', [true, true, true], standalone)
  const layers = useRef(mix)
  const tempo = useRef(bpm)
  const [index, setIndex] = useState(0)
  const [soloFocus, setSoloFocus] = useState(-1)
  const [pass, setPass] = useState<Pass>('backing')
  const [captured, setCaptured] = useState(false)
  const [display, setDisplay] = useState<'names' | 'degrees' | 'follow'>('names')
  const [second, setSecond] = useState(false)
  const [reached, setReached] = useState<number[]>([])
  const [picked, setPicked] = useState<Pick>()
  const [previous, setPrevious] = useState<Pick>()
  const [confirm, setConfirm] = useState<'delete' | 'redo'>()
  const [bars, setBars] = useSaved('jamBars', lesson === 23 ? 8 : 4, standalone)
  const [solos, setSolos] = useSaved<Solos>('solos', {})
  const slot = `${track}-${root}-${bars}`
  const { take, undo } = solos[slot] ?? { take: [] }
  const [dub, dubbing] = useState(true)
  const takeRef = useRef<Take>([])
  const hear = useRef(true)
  const downbeat = useRef(0)
  const lab = useRef<HTMLDivElement>(null)
  const transport = useTransport()
  const ticks = bars * 24
  const lead = pass === 'record' ? 24 : 0
  const record = transport.playing && pass === 'record' && transport.step < ticks + lead
  const countIn = record && transport.step < lead
  const empty = pass === 'record' && !record && !captured
  const replay = transport.playing && !record && !empty && pass !== 'backing'
  const currentTick = transport.playing ? (transport.step - lead) % ticks : soloFocus
  const bar = transport.playing ? Math.max(0, Math.floor(currentTick / 24)) : index
  const atBeat = Math.floor(currentTick / 6)
  const steps = useMemo(() => {
    if (record || !take.length) return []
    const score = Array.from({ length: ticks }, (): number[][] => [])
    for (const { tick, spot } of take) score[tick].push([spot.s + 1, spot.f])
    return score
  }, [record, take, ticks])
  // An empty pass should neither overwrite nor silently replay the previous solo.
  useEffect(() => {
    if (empty && transport.playing) transport.stop()
  }, [empty, transport.playing, transport.stop])
  const chords = chordProgression(g.pattern, root)
  const chord = chords[bar % 4]
  const next = chords[(bar + 1) % 4]
  const scale = scales[g.scale]
  const plan = preset === 0 && lesson !== undefined ? lessonPlan(t, lesson, root, second) : undefined
  const takeTitle = t('titleScale', {
    track: preset === 0 && lesson !== undefined ? t('lesson', { number: lesson + 1 }) : t(g.title),
    key: names[root],
    scale: scale.name,
  })
  const goalIndex = plan ? bar % plan.targets.length : 0
  const target = plan?.targets[goalIndex]
  const upcoming = plan?.targets[(bar + 1) % plan.targets.length]
  const following = !plan && display === 'follow'
  const canReview = !transport.playing && plan && reached.length === plan.targets.length
  const preview = !transport.playing && soloFocus >= 0
  const current =
    picked && Math.floor(picked.step / 24) === Math.floor(transport.step / 24) ? picked : undefined
  const hit = current && current.step + 12 > transport.step ? current.spot : undefined
  // Keep even a short attack visible for one beat, but never carry it into another chord.
  const sounding =
    replay && dub
      ? steps
          .slice(Math.max(bar * 24, currentTick - 5), currentTick + 1)
          .reverse()
          .find((group) => group.length)
      : preview
        ? steps[currentTick]
        : undefined
  const active = hit ? [hit] : sounding?.map(([s, f]) => ({ s: s - 1, f }))
  const focus = active?.[0] ?? current?.spot
  function describe(spot: Spot, c: typeof chord) {
    const pitch = (strings[spot.s] + spot.f) % 12
    const distance = (pitch - root + 12) % 12
    const interval = (pitch - c.key + 12) % 12
    const tone = scales[c.kind].steps.indexOf(interval)
    const inScale = scale.steps.includes(distance)
    const name = inScale && !following ? spell(root, distance) : (c.tones[tone] ?? names[pitch])
    const role =
      tone >= 0
        ? t(inScale ? 'inChord' : 'outsideScale', { chord: c.label, role: t(roles[interval]) })
        : g.scale === 4 && distance === 6
          ? t('blueNote')
          : t(inScale ? 'inScale' : 'nonChord', { chord: c.label })
    return { name, distance, tone, role }
  }
  const played = focus && describe(focus, chord)
  const onTarget = target && focus && target.s === focus.s && target.f === focus.f
  const last = current ? previous : (picked ?? previous)
  const review = last && describe(last.spot, chords[last.bar % 4])
  const trace = record && !captured ? [] : take

  function toggleLayer(index: number) {
    layers.current = mix.map((enabled, i) => (i === index ? !enabled : enabled))
    setMix(layers.current)
  }
  function muteSolo() {
    hear.current = !dub
    dubbing(!dub)
  }
  function releaseNote() {
    if (picked) setPrevious(picked)
    setPicked(undefined)
  }
  function run(mode: Pass) {
    const capture = mode === 'record'
    setPass(mode)
    setCaptured(false)
    releaseNote()
    setSoloFocus(-1)
    setIndex(0)
    takeRef.current = capture ? [] : take
    tempo.current = bpm
    hear.current = true
    dubbing(true)
    if (capture) {
      requestAnimationFrame(() => {
        const panel = lab.current
        if (
          panel &&
          (panel.getBoundingClientRect().bottom > window.innerHeight || panel.getBoundingClientRect().top < 0)
        ) {
          panel.scrollIntoView({ block: panel.offsetHeight > window.innerHeight ? 'start' : 'center' })
        }
      })
    }
    const countIn = capture ? 24 : 0
    transport.start(
      ticks,
      () => 10 / tempo.current,
      (_, at, step) => {
        const elapsed = step - countIn
        if (elapsed < 0) {
          if (elapsed % 6 === 0) audio.drum(elapsed === -24 ? 'accent' : 'click', at)
          return
        }
        if (elapsed === 0) downbeat.current = at
        const tick = elapsed % ticks
        const beat = 60 / tempo.current
        const c = chords[Math.floor(tick / 24) % 4]
        accompany(c, preset, !!custom, layers.current, tick, at, beat)
        if (mode !== 'backing' && (!capture || elapsed >= ticks) && hear.current)
          for (const { spot, tick: time } of takeRef.current) {
            if (time === tick) audio.note(strings[spot.s] + spot.f, at, beat * 1.3, 0.95, spot.s + 1)
          }
      },
      true
    )
  }
  function stop(keepComparison = false) {
    transport.stop()
    if (keepComparison && current && !countIn) setPicked({ ...current, step: -1 })
    else releaseNote()
    setSoloFocus(-1)
    setIndex(bar)
    if (countIn) setPass('backing')
  }
  function reset() {
    stop()
    setPrevious(undefined)
    setReached([])
    setIndex(0)
    setPass('backing')
  }
  function changeTempo(next: number) {
    tempo.current = next
    setBpm(next)
  }
  function changeRound(i: number) {
    if (Number(second) === i) return
    if (transport.playing) releaseNote()
    else {
      stop()
      setIndex(0)
    }
    setReached([])
    setSecond(i === 1)
  }
  function changePreset(i: number) {
    reset()
    if (display === 'follow' && i === 0 && lesson !== undefined) setDisplay('names')
    choose(i)
    setRoot(styles[i].root)
    changeTempo(styles[i].bpm)
  }
  function changeKey(key: number) {
    reset()
    setRoot(key)
  }
  function changeLength(length: number) {
    if (!transport.playing) reset()
    setBars(length)
  }
  function hasTake(key: number, length: number) {
    return !!solos[`${track}-${key}-${length}`]?.take.length
  }
  function captureNote(spot: Spot) {
    setSoloFocus(-1)
    if (picked) setPrevious(picked)
    setPicked({ spot, step: transport.step, bar })
    if (!countIn && target?.s === spot.s && target.f === spot.f && !reached.includes(goalIndex))
      setReached([...reached, goalIndex])
    if (!record || countIn) return
    const tick = Math.max(0, Math.min(ticks - 1, Math.round(((audio.now() - downbeat.current) * bpm) / 10)))
    // Only replace a saved take on the first note, retaining one undo level.
    const played = takeRef.current
    const data = [...played.filter((n) => n.tick !== tick || n.spot.s !== spot.s), { tick, spot }]
    takeRef.current = data
    setCaptured(true)
    setSolos((previous) => {
      const saved = previous[slot]
      const undo = !played.length && saved?.take.length ? saved.take : saved?.undo
      return { ...previous, [slot]: { take: data, undo } }
    })
  }
  function selectChord(i: number) {
    stop()
    setIndex(i + (bar >= 4 ? 4 : 0))
    touchPractice()
    strum(chords[i].notes)
  }
  function goToTick(tick: number) {
    stop()
    setIndex(Math.floor(tick / 24))
    setSoloFocus(tick)
  }
  function playGrid(tick: number) {
    goToTick(tick)
    touchPractice()
    const at = audio.now() + 0.035
    for (const [s, f] of steps[tick]) audio.note(strings[s - 1] + f, at, (60 / bpm) * 1.3, 0.95, s)
  }
  function restore() {
    if (!undo) return
    reset()
    setSolos({ ...solos, [slot]: { take: undo } })
  }
  function confirmChange() {
    setConfirm(undefined)
    if (confirm === 'delete') {
      reset()
      setSolos({ ...solos, [slot]: { take: [], undo: take } })
    } else run('record')
  }
  return {
    lesson,
    root,
    changeKey,
    g,
    plan,
    bpm,
    mix,
    toggleLayer,
    preset,
    changePreset,
    styles,
    scale,
    record,
    empty,
    take,
    undo,
    restore,
    hasTake,
    bar,
    bars,
    changeLength,
    countIn,
    trace,
    takeTitle,
    steps,
    goToTick,
    currentTick,
    atBeat,
    playGrid,
    chords,
    chord,
    next,
    played,
    last,
    review,
    active,
    focus,
    canReview,
    onTarget,
    target,
    upcoming,
    second,
    changeRound,
    following,
    display,
    setDisplay,
    playing: transport.playing,
    stop,
    run,
    changeTempo,
    captureNote,
    selectChord,
    replay,
    dub,
    muteSolo,
    confirm,
    confirmChange,
    setConfirm,
    lab,
  }
}
export type JamSession = ReturnType<typeof useJamSession>
