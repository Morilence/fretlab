import { useLayoutEffect, useRef, useState } from 'react'
import * as T from 'three'
import type { GuitarKind } from './audio'
import { names, strings } from './music'
import { fretLabel } from './ui'
import { fretX, instrument, nut, stringY, wireZ } from './guitarModel'
import './guitar3d.css'

type Spot = { s: number; f: number }
type Props = {
  guitar: GuitarKind
  frets: number
  overview: boolean
  markers: (Spot & { label: string; root?: boolean })[]
  active: Spot[]
  target?: Spot
  onPick: (spot: Spot) => void
  onUnavailable: () => void
  playing?: boolean
  voicing?: number[]
  onNeck?: () => void
  attack?: number
}

export default function Guitar3D({
  guitar,
  frets,
  overview,
  markers,
  active,
  target,
  onPick,
  onUnavailable,
  playing,
  voicing,
  onNeck,
  attack,
}: Props) {
  const whole = !!voicing && overview
  const [macro, focusBridge] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof mountGuitar>>(undefined)
  const fallback = useRef(onUnavailable)
  const gestures = useRef(new Map<number, number>())
  const selected = new Set(active.map((p) => p.f * 6 + p.s))
  const highlighted = new Map(markers.map((p) => [p.f * 6 + p.s, p]))
  const fretsList = Array.from({ length: frets + 1 }, (_, i) => i)
  const [cursor, setCursor] = useState(0)
  const string = cursor % 6
  const bass = voicing ? 5 - voicing.findIndex((f) => f >= 0) : 5
  const chord = active.map((p) => p.f * 6 + p.s).join(',')
  useLayoutEffect(() => {
    fallback.current = onUnavailable
  }, [onUnavailable])
  useLayoutEffect(() => {
    const host = stage.current!
    const canvas = host.querySelector('canvas')!
    const unsupported = () => fallback.current()
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!gl) {
      unsupported()
      return
    }
    canvas.addEventListener('webglcontextlost', unsupported)
    const scene = mountGuitar(host, canvas, gl, frets, overview, guitar)
    view.current = scene
    return () => {
      canvas.removeEventListener('webglcontextlost', unsupported)
      view.current = undefined
      scene.dispose()
    }
  }, [frets, guitar])
  useLayoutEffect(() => {
    view.current?.zoom(overview, macro)
  }, [overview, macro, frets, guitar])
  useLayoutEffect(() => {
    view.current?.highlight(active, !!playing, target?.f)
  }, [chord, playing, frets, guitar, target?.f, attack])
  function play(index: number) {
    const pos = { s: index % 6, f: Math.floor(index / 6) }
    view.current?.strike(pos.s, pos.f)
    onPick(pos)
  }
  function down(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const target = (e.target as Element).closest<HTMLElement>('button[data-spot]')
    if (!target) return
    const index = Number(target.dataset.spot)
    gestures.current.set(e.pointerId, index)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.pointerType !== 'touch') play(index)
  }
  function move(e: React.PointerEvent<HTMLDivElement>) {
    const prev = gestures.current.get(e.pointerId)
    if (prev === undefined) return
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('button[data-spot]')
    if (!target || !e.currentTarget.contains(target)) return
    const next = Number(target.dataset.spot)
    if (prev === next || prev === -next - 1) return
    if (e.pointerType === 'touch' && prev >= 0) play(prev)
    gestures.current.set(e.pointerId, -next - 1)
    if (whole && voicing) {
      const from = (prev < 0 ? -prev - 1 : prev) % 6
      const to = next % 6
      const inc = Math.sign(to - from)
      for (let s = from + inc; s !== to; s += inc) {
        if (voicing[5 - s] >= 0) play(voicing[5 - s] * 6 + s)
      }
    }
    play(next)
  }
  function up(e: React.PointerEvent<HTMLDivElement>) {
    const prev = gestures.current.get(e.pointerId)
    if (prev !== undefined && prev >= 0 && e.pointerType === 'touch') play(prev)
    gestures.current.delete(e.pointerId)
  }
  return (
    <div className="g3-scroll">
      <div
        ref={stage}
        className="g3-view"
        data-overview={overview || undefined}
        data-instrument={whole || undefined}
        data-macro={macro || undefined}
        role="group"
        aria-label="可弹奏的 3D 吉他指板"
        onKeyDown={(e) => {
          const current = (e.target as HTMLElement).closest<HTMLElement>('[data-spot]')
          if (!current) return
          const index = Number(current.dataset.spot)
          const s = index % 6
          const f = Math.floor(index / 6)
          let next
          if (e.key === 'ArrowLeft') next = index - 6
          else if (e.key === 'ArrowRight') next = index + 6
          else if (e.key === 'ArrowUp') next = index - Number(s > 0)
          else if (e.key === 'ArrowDown') next = index + Number(s < 5)
          else if (e.key === 'Home') next = s
          else if (e.key === 'End') next = frets * 6 + s
          else return
          e.preventDefault()
          const target = whole
            ? e.currentTarget.querySelector<HTMLElement>('.g3-pick[data-string="' + (next - f * 6) + '"][data-spot]')
            : e.currentTarget.querySelector<HTMLElement>('.g3-spot[data-spot="' + next + '"]')
          if (target && target !== current) {
            target.focus()
          }
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={(e) => gestures.current.delete(e.pointerId)}
        onLostPointerCapture={(e) => gestures.current.delete(e.pointerId)}
      >
        <canvas aria-hidden title={overview ? '拖动旋转吉他' : '左右拖动查看其他把位'} />
        {fretsList.map((f) =>
          strings.map((base, s) => {
            const index = f * 6 + s
            const marker = highlighted.get(index)
            const live = selected.has(index)
            const label = marker?.label ?? names[(base + f) % 12]
            return (
              <button
                key={index}
                type="button"
                data-spot={index}
                tabIndex={index === Math.min(cursor, frets * 6 + string) ? 0 : -1}
                onFocus={() => setCursor(index)}
                data-target={target?.s === s && target.f === f ? '' : undefined}
                className={
                  'g3-spot' +
                  (marker ? ' g3-mark' : '') +
                  (live ? ' g3-live' : '') +
                  (marker?.root ? ' g3-tonic' : '')
                }
                aria-label={`${s + 1} 弦 ${f} 品 ${label}`}
                onClick={(e) => {
                  if (!e.detail) play(index)
                }}
              >
                <span>{!overview && fretLabel(label)}</span>
                {overview && (
                  <strong
                    className="g3-caption"
                    data-current={live && active.length === 1 ? '' : undefined}
                    style={{ bottom: `calc(${(s + 1) * 100}% + var(--space-3))` }}
                  >
                    {label}
                    <small>{s + 1} 弦 · {f ? f + ' 品' : '空弦'}</small>
                  </strong>
                )}
              </button>
            )
          })
        )}
        {voicing && (
          <div className="g3-plucking">
            <div className="g3-resonance" aria-hidden>
              {active.length > 0 && <i key={attack + ':' + chord} />}
            </div>
            {strings.map((midi, s) => {
              const f = voicing[5 - s]
              return (
                <button
                  key={s}
                  className="g3-pick"
                  type="button"
                  data-spot={f >= 0 ? f * 6 + s : undefined}
                  data-string={s}
                  data-bass={s === bass || undefined}
                  aria-label={f >= 0 ? '拨响 ' + (s + 1) + ' 弦 ' + names[(midi + f) % 12] : '不弹 ' + (s + 1) + ' 弦'}
                  disabled={f < 0}
                  tabIndex={s === Math.min(string, bass) ? 0 : -1}
                  onFocus={() => setCursor(f * 6 + s)}
                  onClick={(e) => { if (!e.detail) play(f * 6 + s) }}
                >
                  <span>{f < 0 ? '×' : names[(midi + f) % 12]}</span>
                </button>
              )
            })}
            <div className="g3-neck" aria-hidden onClick={onNeck} />
            <button className="neck-pin" type="button" onClick={() => { focusBridge(false); onNeck?.() }}>
              <i />看指法
            </button>
            <button className="sweep-pin" type="button" onClick={() => focusBridge(!macro)}>
              <i />{macro ? '回到整琴' : '放大扫弦'}
            </button>
          </div>
        )}
        <div className="g3-scale" aria-hidden>
          {fretsList.map((f) => (
            <div key={f} className={active.some((p) => p.f === f) ? 'g3-fret-active' : ''}>
              {f || '空弦'}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function mountGuitar(
  host: HTMLDivElement,
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  count: number,
  overview: boolean,
  guitar: GuitarKind
) {
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  // The thinnest strings are subpixel in the wide view. Supersample on
  // standard displays too, within a fixed drawing-buffer budget.
  const density = Math.max(2, Math.min(2.5, window.devicePixelRatio))
  renderer.setClearColor(0, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  const scene = new T.Scene()
  // A dark studio with narrow light strips keeps the grain visible in polished
  // timber. The same strips reflect around the edges of the nickel hardware.
  const room = new T.Scene()
  room.background = new T.Color(0.018, 0.014, 0.013)
  const panel = new T.PlaneGeometry()
  const lamps = [
    [-3.8, 4.8, 2, 6.8, 1.5, 6.4],
    [3.5, 5, -2, 8, 1.7, 4.8],
    [1.8, 1, 4, 0.95, 4.7, 3.6],
    [-2.3, 0, 3, 0.9, 5, 1.75],
    [1.8, -5, 2, 8, 1.5, 1.2],
    [-2.1, -2.4, -4, 6, 1.6, 1.8],
  ].map(([x, y, z, w, h, b]) => {
    const light = new T.Mesh(panel, new T.MeshBasicMaterial({ color: new T.Color(b, b * 0.95, b * 0.9) }))
    light.position.set(x, y, z)
    light.scale.set(w, h, 1)
    light.lookAt(0, 0, 0)
    room.add(light)
    return light
  })
  const generator = new T.PMREMGenerator(renderer)
  const reflections = generator.fromScene(room, 0.03, 0.1, 100)
  lamps.forEach((l) => l.material.dispose())
  panel.dispose()
  generator.dispose()
  scene.environment = reflections.texture
  scene.environmentIntensity = 0.68
  const key = new T.DirectionalLight(0xffedd7, 1.7)
  key.position.set(-520, 1570, 1270)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 1536)
  Object.assign(key.shadow.camera, { left: -1290, right: 1290, top: 580, bottom: -580, near: 50, far: 3500 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.72
  key.shadow.bias = -0.00015
  key.shadow.radius = 2.8
  const fill = new T.DirectionalLight(0xd5e4ff, 0.34)
  fill.position.set(1400, -300, 540)
  const rim = new T.DirectionalLight(0xfff1de, 2.15)
  rim.position.set(500, 1350, -600)
  const edge = new T.PointLight(0xffdfb8, 110000)
  edge.position.set(1280, 550, 340)
  scene.add(key, fill, rim, edge)
  const camera = new T.OrthographicCamera(-744, 744, 214, -214, 5, 5800)
  camera.position.z = 3000
  const joint = new T.Group()
  let raf = 0,
    closed = false
  function invalidate() {
    if (!closed && !raf) raf = requestAnimationFrame(frame)
  }
  const acoustic = guitar === 'acoustic'
  const model = instrument(count, invalidate, guitar)
  const center = acoustic ? 1128 : 1100
  model.group.position.x = -center
  joint.add(model.group)
  scene.add(joint)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const controls = Array.from(host.querySelectorAll<HTMLElement>('.g3-spot'))
  const pluckers = Array.from(host.querySelectorAll<HTMLElement>('.g3-pick'))
  const neck = host.querySelector<HTMLElement>('.neck-pin')
  const neckArea = host.querySelector<HTMLElement>('.g3-neck')
  const sweep = host.querySelector<HTMLElement>('.sweep-pin')
  const resonance = host.querySelector<HTMLElement>('.g3-resonance')
  const showcase = !!neck
  let entrance = showcase && overview && !reduce ? 1 : 0
  const labels = Array.from(host.querySelectorAll<HTMLElement>('.g3-scale > div'))
  const pressed = new Map<HTMLElement, number>()
  const scroller = host.parentElement!
  let destination = Number(overview)
  let zoom = destination
  let closeup = 0
  let focus = 0
  let ax = 0,
    ay = 0,
    tiltX = 0,
    tiltY = 0
  let yawAt = 0,
    pitchAt = 0,
    drag: number | undefined
  let width = 0,
    height = 0,
    prevTime = 0
  const projected = new T.Vector3()
  // The nut, frets and saddle share one scale, independent of the exercise
  // and viewport. A long fingerboard pans under the viewport at this scale.
  const nearScale = 1.26
  // Leave just one playable open-string column before the nut. The headstock
  // belongs to the overview and never adds empty travel to the fingerboard.
  const openWidth = 48
  const nearX = (x: number) => (x - nut + openWidth) * nearScale + 5
  const xAt = (f: number) => (f ? (fretX(f - 1) + fretX(f)) / 2 : nut - openWidth / 2)
  const pixelAt = (f: number) => nearX(xAt(f))
  let savedScroll = 0
  let dragStart = 0
  let panFrame = 0
  function position() {
    const fullScale = showcase
      ? Math.min((viewport - 272) / 2320, (height - 36) / (acoustic ? 1120 : 1060)) * (1 + entrance * 0.12)
      : Math.min((viewport - 40) / 2330, (height - 24) / (acoustic ? 990 : 794))
    const scale = T.MathUtils.lerp(nearScale, T.MathUtils.lerp(fullScale, (viewport - 325) / 602, closeup), zoom)
    camera.left = -width / (2 * scale)
    camera.right = -camera.left
    camera.top = height / (2 * scale)
    camera.bottom = -camera.top
    const pan = destination ? savedScroll : scroller.scrollLeft
    const nearCenter = nearX(center) - pan
    const centerOffset = showcase ? 136 - (1590 - center) * scale * closeup : 0
    const screenCenter = T.MathUtils.lerp(nearCenter, viewport / 2 + centerOffset, zoom)
    camera.position.x = (width / 2 - scroller.scrollLeft - screenCenter) / scale
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    joint.position.y = T.MathUtils.lerp(4, showcase ? 145 - closeup * 125 : acoustic ? -12 : -24, zoom)
    joint.rotation.set(
      -0.145 - (showcase ? 0.20 : 0.14) * zoom + tiltX - entrance * 0.26,
      (showcase ? 0.13 : -0.065) * zoom + tiltY - entrance * 0.58,
      (showcase ? -0.245 + closeup * 0.20 : 0.035) * zoom - entrance * 0.085
    )
    joint.updateMatrixWorld()
    renderer.shadowMap.needsUpdate = true
    host.style.setProperty('--g3-diameter', Math.min(22, 18.5 * scale) + 'px')
    if (showcase && destination) {
      const point = (x: number, y: number) => {
        projected.set(x, y, 13).applyMatrix4(model.group.matrixWorld).project(camera)
        return [(1 + projected.x) * 0.5 * width, (1 - projected.y) * 0.5 * height]
      }
      const start = fretX(count) + 14
      for (let s = 0; s < 6; s++) {
        const [x, y] = point(start, stringY(start, s))
        const [endX, endY] = point(1796, stringY(1796, s))
        const angle = Math.atan2(endY - y, endX - x)
        const style = pluckers[s].style
        style.width = Math.hypot(endX - x, endY - y) + 'px'
        style.height = 23 * scale * Math.cos(joint.rotation.x) + 1 + 'px'
        style.transform = 'translate(' + x + 'px,' + y + 'px) translateY(-50%) rotate(' + angle + 'rad)'
      }
      const [x0, y0] = point(nut, 0)
      const [x1, y1] = point(start, 0)
      neckArea!.style.width = Math.hypot(x1 - x0, y1 - y0) + 'px'
      neckArea!.style.height = 104 * scale + 'px'
      neckArea!.style.transform = `translate(${x0}px, ${y0}px) translateY(-50%) rotate(${Math.atan2(y1-y0, x1-x0)}rad)`
      const [nx, ny] = point(820 + closeup * 630, 50)
      neck.style.left = nx + 'px'
      neck.style.top = ny + 'px'
      const [sx, sy] = point(T.MathUtils.lerp(acoustic ? 1464 : 1560, 1650, closeup), -70)
      sweep!.style.left = sx + 'px'
      sweep!.style.top = Math.min(height - 121, sy) + 'px'
      const [x, y] = point(acoustic ? 1464 : 1560, 0)
      resonance!.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')'
      return
    }
    for (let f = 0; f <= count; f++) {
      const x = xAt(f)
      const hitWidth = (f ? fretX(f) - fretX(f - 1) : openWidth) * scale
      const spacing = stringY(x, 2) * 2 * scale * Math.cos(joint.rotation.x)
      const font = Math.min(13, 11.8 * scale, (hitWidth - 2) * 0.45)
      for (let s = 0; s < 6; s++) {
        const z = wireZ(s) + (x - nut) * 0.005
        projected.set(x, stringY(x, s), z).applyMatrix4(model.group.matrixWorld).project(camera)
        const b = controls[f * 6 + s]
        b.style.left = (1 + projected.x) * 0.5 * width + 'px'
        b.style.top = (1 - projected.y) * 0.5 * height + 'px'
        b.style.width = hitWidth + 'px'
        b.style.setProperty('--g3-spacing', spacing + 'px')
        b.style.setProperty('--g3-font', font + 'px')
      }
      projected.set(x, -94, 0).applyMatrix4(model.group.matrixWorld).project(camera)
      const label = labels[f]
      label.style.left = (1 + projected.x) * 0.5 * width + 'px'
      label.style.top = Math.min(height - 13, (1 - projected.y) * 0.5 * height) + 'px'
    }
  }
  function frame(now: number) {
    raf = 0
    const d = 1 - Math.exp(-Math.min(35, now - prevTime) / 80)
    prevTime = now
    const moving = entrance > 0 || zoom !== destination || closeup !== focus || tiltX !== ax || tiltY !== ay
    if (moving) {
      const travel = (a: number, b: number) =>
        Math.abs(a - b) < 0.00045 || reduce ? b : T.MathUtils.lerp(a, b, d)
      entrance = entrance < .001 || reduce ? 0 : entrance * (1 - d * .64)
      zoom = travel(zoom, destination)
      closeup = travel(closeup, focus)
      tiltX = travel(tiltX, ax)
      tiltY = travel(tiltY, ay)
      position()
    }
    const vibrating = model.vibrate(now)
    if (width && height) renderer.render(scene, camera)
    if (moving || vibrating) invalidate()
  }
  let viewport = 0
  function followFrets(frets: number[], instant: boolean) {
    if (destination || viewport >= width || !frets.length || drag !== undefined) return
    cancelAnimationFrame(panFrame)
    const right = pixelAt(Math.max(...frets))
    const first = pixelAt(Math.min(...frets))
    // An open string can sound alongside a high fret. Keep the fretting hand
    // visible if the whole chord doesn't fit in a narrow lesson panel.
    const left = right - first > viewport - 36 ? right : first
    const margin = Math.min(66, viewport * 0.11, (viewport - (right - left)) / 2)
    const start = scroller.scrollLeft
    if (left >= start + Math.min(margin, pixelAt(0)) && right <= start + viewport - margin) return
    const to = T.MathUtils.clamp((left + right - viewport) / 2, 0, width - viewport)
    if (instant || reduce) {
      scroller.scrollLeft = to
      return
    }
    // Browser smooth scrolling can outlast an eighth note on long jumps.
    const began = performance.now()
    function pan(now: number) {
      const t = T.MathUtils.clamp((now - began) / 140, 0, 1)
      scroller.scrollLeft = T.MathUtils.lerp(start, to, 1 - (1 - t) ** 3)
      if (t < 1) panFrame = requestAnimationFrame(pan)
    }
    panFrame = requestAnimationFrame(pan)
  }
  function resize() {
    const align = viewport !== scroller.clientWidth || width !== host.clientWidth
    viewport = scroller.clientWidth
    width = host.clientWidth
    height = host.clientHeight
    if (!width || !height) return
    const ratio = Math.min(density, Math.sqrt(3200000 / (width * height)))
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    if (align && !destination) {
      const live = controls.filter((b) => b.classList.contains('g3-live'))
      const marked = controls.filter((b) => b.classList.contains('g3-mark'))
      const frets = (live.length ? live : marked).map((b) => Math.floor(Number(b.dataset.spot) / 6))
      // Frame a compact lesson fingering even before the first note plays.
      if (live.length || (frets.length && pixelAt(frets[frets.length - 1]) - pixelAt(frets[0]) <= viewport - 36)) {
        followFrets(frets, true)
      }
    }
    position()
    invalidate()
  }
  function fit() {
    host.style.minWidth = destination ? '100%' : nearX(fretX(count) + 150) + 'px'
    if (!destination && savedScroll) scroller.scrollLeft = savedScroll
    resize()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  observer.observe(scroller)
  fit()
  function down(e: PointerEvent) {
    cancelAnimationFrame(panFrame)
    if (e.button !== 0 || e.target !== canvas) return
    drag = e.pointerId
    yawAt = e.clientX
    pitchAt = e.clientY
    dragStart = scroller.scrollLeft
    canvas.setPointerCapture(drag)
  }
  function move(e: PointerEvent) {
    if (drag === undefined && destination && showcase && !focus && !reduce && !e.buttons && e.pointerType === 'mouse') {
      const rect = host.getBoundingClientRect()
      ax = (0.5 - (e.clientY - rect.top) / height) * 0.14
      ay = ((e.clientX - rect.left) / width - 0.5) * 0.19
      invalidate()
      return
    }
    if (e.pointerId !== drag) return
    if (focus) return
    if (!destination) {
      scroller.scrollLeft = dragStart + yawAt - e.clientX
      return
    }
    ax = T.MathUtils.clamp((e.clientY - pitchAt) * 0.003, -0.45, 0.49)
    ay = T.MathUtils.clamp((e.clientX - yawAt) * 0.0016, -0.26, 0.26)
    invalidate()
  }
  function release(e: PointerEvent) {
    if (e.pointerId !== drag) return
    drag = undefined
    ax = ay = 0
    invalidate()
  }
  const leave = () => {
    ax = ay = 0
    invalidate()
  }
  host.addEventListener('pointerdown', down)
  host.addEventListener('pointerleave', leave)
  host.addEventListener('pointermove', move)
  canvas.addEventListener('lostpointercapture', release)
  return {
    zoom(wide: boolean, macro: boolean) {
      if (focus !== Number(macro)) {
        focus = Number(macro)
        ax = ay = 0
        invalidate()
      }
      if (destination === Number(wide)) return
      cancelAnimationFrame(panFrame)
      if (wide) savedScroll = scroller.scrollLeft
      entrance = ax = ay = 0
      destination = Number(wide)
      fit()
    },
    strike(s: number, f: number) {
      if (!reduce) model.pluck(s, f)
      const target = showcase && destination ? pluckers[s] : controls[f * 6 + s]
      window.clearTimeout(pressed.get(target))
      target.dataset.struck = ''
      pressed.set(
        target,
        window.setTimeout(() => {
          delete target.dataset.struck
          pressed.delete(target)
        }, 320)
      )
    },
    highlight(spots: Spot[], playing: boolean, target?: number) {
      model.lightStrings(showcase && !reduce ? [] : spots.map((p) => p.s))
      if (!spots.length) {
        if (target !== undefined) followFrets([target], false)
        return
      }
      if (!reduce) spots.forEach((p, i) => model.pluck(p.s, p.f, showcase ? i * 32 : 0))
      if (playing || !spots.some((p) => pressed.has(controls[p.f * 6 + p.s]))) {
        followFrets(spots.map((p) => p.f), false)
      }
    },
    dispose() {
      closed = true
      cancelAnimationFrame(raf)
      cancelAnimationFrame(panFrame)
      pressed.forEach((timer, button) => {
        window.clearTimeout(timer)
        delete button.dataset.struck
      })
      observer.disconnect()
      host.removeEventListener('pointerdown', down)
      host.removeEventListener('pointerleave', leave)
      host.removeEventListener('pointermove', move)
      canvas.removeEventListener('lostpointercapture', release)
      key.shadow.dispose()
      model.dispose()
      reflections.dispose()
      renderer.dispose()
    },
  }
}
