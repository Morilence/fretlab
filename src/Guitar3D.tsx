import { useLayoutEffect, useRef } from 'react'
import * as T from 'three'
import { names, strings } from './music'
import { fretLabel } from './ui'
import { fretX, instrument, nut, stringY, wireZ } from './guitarModel'
import './guitar3d.css'

type Spot = { s: number; f: number }
type Props = {
  frets: number
  overview: boolean
  markers: (Spot & { label: string; root?: boolean })[]
  active: Spot[]
  target?: Spot
  onPick: (spot: Spot) => void
  onUnavailable: () => void
  follow?: boolean
}

export default function Guitar3D({
  frets,
  overview,
  markers,
  active,
  target,
  onPick,
  onUnavailable,
  follow,
}: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<ReturnType<typeof mountGuitar>>(undefined)
  const fallback = useRef(onUnavailable)
  const gestures = useRef(new Map<number, number>())
  const selected = new Set(active.map((p) => p.f * 6 + p.s))
  const highlighted = new Map(markers.map((p) => [p.f * 6 + p.s, p]))
  const fretsList = Array.from({ length: frets + 1 }, (_, i) => i)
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
    const scene = mountGuitar(host, canvas, gl, frets, overview)
    view.current = scene
    return () => {
      canvas.removeEventListener('webglcontextlost', unsupported)
      view.current = undefined
      scene.dispose()
    }
  }, [frets])
  useLayoutEffect(() => {
    view.current?.zoom(overview)
  }, [overview, frets])
  useLayoutEffect(() => {
    view.current?.highlight(active, !!follow)
  }, [chord, follow, frets, overview])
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
        style={{ minWidth: overview ? '100%' : 'var(--g3-min-width, ' + Math.max(920, 66 * frets) + 'px)' }}
        role="group"
        aria-label="可弹奏的 3D 吉他指板"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={(e) => gestures.current.delete(e.pointerId)}
        onLostPointerCapture={(e) => gestures.current.delete(e.pointerId)}
      >
        <canvas aria-hidden />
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
  overview: boolean
) {
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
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
  key.shadow.mapSize.set(2048, 1024)
  Object.assign(key.shadow.camera, { left: -1290, right: 1290, top: 580, bottom: -580, near: 50, far: 3500 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.72
  key.shadow.bias = -0.00015
  key.shadow.radius = 2.8
  const fill = new T.DirectionalLight(0xe4edff, 0.28)
  fill.position.set(1400, -300, 540)
  const rim = new T.DirectionalLight(0xfff1de, 2.15)
  rim.position.set(500, 1350, -600)
  scene.add(key, fill, rim)
  const camera = new T.OrthographicCamera(-744, 744, 214, -214, 5, 5800)
  camera.position.z = 3000
  const joint = new T.Group()
  let raf = 0,
    closed = false
  function invalidate() {
    if (!closed && !raf) raf = requestAnimationFrame(frame)
  }
  const model = instrument(count, invalidate)
  model.group.position.x = -1095
  joint.add(model.group)
  scene.add(joint)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const controls = Array.from(host.querySelectorAll<HTMLElement>('.g3-spot'))
  const labels = Array.from(host.querySelectorAll<HTMLElement>('.g3-scale > div'))
  const pressed = new Map<HTMLElement, number>()
  const scroller = host.parentElement!
  let destination = Number(overview)
  let zoom = destination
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
  const fretCenters: number[] = []
  const xAt = (f: number) => (f === 0 ? nut - 30 : (fretX(f - 1, count) + fretX(f, count)) / 2)
  function position() {
    // A split pane frames the frets. Wider panels leave room around the headstock.
    const closeUp = width < 840
    const nearWidth = closeUp ? 1150 : viewport < width ? 1488 : 1590
    const narrowHeight = T.MathUtils.clamp((nearWidth * height) / width, 336, closeUp ? 376 : 530)
    const broadHeight = T.MathUtils.clamp((2310 * height) / width, 685, 800)
    const w = T.MathUtils.lerp(nearWidth, 2310, zoom)
    const h = T.MathUtils.lerp(narrowHeight, broadHeight, zoom)
    camera.left = -w / 2
    camera.right = w / 2
    camera.top = h / 2
    camera.bottom = -h / 2
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    joint.position.set((1 - zoom) * (closeUp ? 245 : 351), closeUp ? 0 : -h * 0.024, 0)
    joint.rotation.set(-0.195 - 0.17 * zoom + tiltX, 0.007 - 0.1 * zoom + tiltY, 0.005 + 0.042 * zoom)
    joint.updateMatrixWorld()
    renderer.shadowMap.needsUpdate = true
    const dial = Math.max(
      9,
      Math.min(
        33,
        (24 * height) / h,
        (((fretX(count, count) - fretX(count - 1, count)) * width) / w) * 0.78
      )
    )
    host.style.setProperty('--g3-diameter', dial + 'px')
    host.style.setProperty('--g3-font', Math.min(16, 0.68 * dial) + 'px')
    host.style.setProperty('--g3-fret', Math.max(11, Math.min(14, (width / w) * 17)) + 'px')
    for (let f = 0; f <= count; f++) {
      const x = xAt(f)
      const hitWidth = ((f === 0 ? 60 : fretX(f, count) - fretX(f - 1, count)) * width) / w
      const spacing = ((stringY(x, 2) * 2 * height) / h) * Math.cos(joint.rotation.x)
      for (let s = 0; s < 6; s++) {
        const z = wireZ(s) + (x - nut) * 0.005
        projected.set(x, stringY(x, s), z).applyMatrix4(model.group.matrixWorld).project(camera)
        const b = controls[f * 6 + s]
        b.style.left = (1 + projected.x) * 0.5 * width + 'px'
        b.style.top = (1 - projected.y) * 0.5 * height + 'px'
        b.style.width = hitWidth + 'px'
        b.style.setProperty('--g3-spacing', spacing + 'px')
      }
      projected.set(x, -151, 0).applyMatrix4(model.group.matrixWorld).project(camera)
      const label = labels[f]
      const mid = (1 + projected.x) * 0.5 * width
      fretCenters[f] = mid
      label.style.left = mid + 'px'
      label.style.top = Math.min(height - 13, (1 - projected.y) * 0.5 * height) + 'px'
    }
  }
  function frame(now: number) {
    raf = 0
    const d = 1 - Math.exp(-Math.min(35, now - prevTime) / 80)
    prevTime = now
    const moving = zoom !== destination || tiltX !== ax || tiltY !== ay
    if (moving) {
      const travel = (a: number, b: number) =>
        Math.abs(a - b) < 0.00045 || reduce ? b : T.MathUtils.lerp(a, b, d)
      zoom = travel(zoom, destination)
      tiltX = travel(tiltX, ax)
      tiltY = travel(tiltY, ay)
      position()
    }
    const vibrating = model.vibrate(now)
    if (width && height) renderer.render(scene, camera)
    if (moving || vibrating) invalidate()
  }
  let viewport = 0
  function resize() {
    const nextWidth = scroller.clientWidth
    const align = nextWidth !== viewport || host.clientWidth !== width
    viewport = nextWidth
    width = host.clientWidth
    height = host.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height, false)
    position()
    if (align && viewport < width) {
      const active = controls.findIndex((b) => b.classList.contains('g3-live'))
      const first = active >= 0 ? active : controls.findIndex((b) => b.classList.contains('g3-mark'))
      const start = xAt(Math.floor(Math.max(0, first) / 6))
      // Align to the final near view even if the camera is still zooming back.
      scroller.scrollLeft = Math.max(
        ((nut - 30) * width) / 1488 - 54,
        (start * width) / 1488 - viewport * 0.3
      )
    }
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  observer.observe(scroller)
  resize()
  function down(e: PointerEvent) {
    if (e.button !== 0 || e.target !== canvas) return
    drag = e.pointerId
    yawAt = e.clientX
    pitchAt = e.clientY
    canvas.setPointerCapture(drag)
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== drag) return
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
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('lostpointercapture', release)
  return {
    zoom(wide: boolean) {
      destination = Number(wide)
      invalidate()
    },
    strike(s: number, f: number) {
      if (!reduce) model.pluck(s, f)
      const target = controls[f * 6 + s]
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
    highlight(spots: Spot[], follow: boolean) {
      model.lightStrings(spots.map((p) => p.s))
      if (!spots.length) return
      if (!reduce) for (const p of spots) model.pluck(p.s, p.f)
      if (!follow || scroller.clientWidth >= width) return
      const xs = spots.map((p) => fretCenters[p.f])
      const left = Math.min(...xs)
      const right = Math.max(...xs)
      if (left < scroller.scrollLeft + 23 || right > scroller.scrollLeft + scroller.clientWidth - 23)
        scroller.scrollTo({
          left: (left + right - scroller.clientWidth) / 2,
          behavior: reduce ? 'instant' : 'smooth',
        })
    },
    dispose() {
      closed = true
      cancelAnimationFrame(raf)
      pressed.forEach((timer, button) => {
        window.clearTimeout(timer)
        delete button.dataset.struck
      })
      observer.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('lostpointercapture', release)
      key.shadow.dispose()
      model.dispose()
      reflections.dispose()
      renderer.dispose()
    },
  }
}
