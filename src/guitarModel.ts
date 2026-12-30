import * as T from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const nut = 366
const end = 1414
export const bridge = 1796
// The last playable fret is fitted to the visible section of neck. Preserve the
// semitone ratio of the intervening fret positions at every zoom level.
export function fretX(f: number, count: number) {
  return nut + ((end - nut - 18) * (1 - 2 ** (-f / 12))) / (1 - 2 ** (-count / 12))
}
export const stringY = (x: number, s: number) => (2.5 - s) * (22.1 + (x - nut) * 0.0066)
export const wireZ = (s: number) => 11 + s * 0.3

export function instrument(count: number, invalidate: () => void) {
  const group = new T.Group()
  const parts = new Map<T.Material, T.BufferGeometry[]>()
  const materials = new Set<T.MeshStandardMaterial>()
  const maps: T.Texture[] = []
  const mat = (color: string, metalness = 0, roughness = 0.5) => {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness })
    materials.add(m)
    return m
  }
  function add(m: T.Material, geometry: T.BufferGeometry, x = 0, y = 0, z = 0) {
    if (!parts.has(m)) parts.set(m, [])
    const geo = geometry.index ? geometry.toNonIndexed() : geometry
    if (geo !== geometry) geometry.dispose()
    parts.get(m)!.push(geo.translate(x, y, z))
  }
  function extrude(m: T.Material, shape: T.Shape, z: number, depth: number, bevel: number) {
    const solid = toCreasedNormals(
      new T.ExtrudeGeometry(shape, {
        depth: depth - bevel * 2,
        bevelEnabled: !!bevel,
        bevelSegments: bevel > 5 ? 8 : 4,
        bevelSize: bevel,
        bevelThickness: bevel,
        curveSegments: 24,
      }),
      0.68
    )
    // Preserve grain and contact shading as the top rolls over the bevel.
    const pos = solid.getAttribute('position')
    const uv = solid.getAttribute('uv')
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i))
    add(m, solid, 0, 0, z - depth + bevel)
  }
  function disc(m: T.Material, x: number, y: number, z: number, r: number, h: number, sides = 32) {
    add(m, new T.CylinderGeometry(r, r * 1.04, h, sides).rotateX(Math.PI / 2), x, y, z)
  }
  function ring(m: T.Material, x: number, y: number, z: number, r: number, section: number) {
    add(m, new T.TorusGeometry(r, section, 8, 36), x, y, z)
  }
  function block(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    angle = 0
  ) {
    add(m, new RoundedBoxGeometry(w, h, d, 3, r).rotateZ(angle), x, y, z)
  }
  function rod(
    m: T.Material,
    x: number,
    y: number,
    z: number,
    x2: number,
    y2: number,
    z2: number,
    r: number
  ) {
    const axis = new T.Vector3(x2 - x, y2 - y, z2 - z)
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.clone().normalize())
    add(
      m,
      new T.CylinderGeometry(r, r, axis.length(), 12).applyQuaternion(q),
      (x + x2) / 2,
      (y + y2) / 2,
      (z + z2) / 2
    )
  }
  function wood(url: string, span: number, height: number, tint: string, rough: number) {
    const t = new T.TextureLoader().load(url, invalidate)
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping
    t.repeat.set(1 / span, 1 / height)
    t.offset.y = 0.5
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 4
    maps.push(t)
    const m = mat(tint, 0, rough)
    m.map = t
    return m
  }
  const maple = wood(new URL('./maple.webp', import.meta.url).href, 480, 280, '#eff3e8', 0.49)
  const ebony = wood(new URL('./rosewood.webp', import.meta.url).href, 1240, 270, '#cdaf9f', 0.32)
  const chrome = mat('#fff8f0', 0.98, 0.115),
    steel = mat('#b6afa8', 0.94, 0.235)
  const nutMaterial = mat('#f6e7c9', 0.04, 0.25),
    pearl = mat('#eee5d2', 0.24, 0.27)
  const black = mat('#171312', 0.18, 0.36),
    ink = mat('#272220', 0, 0.5)
  const varnish = mat('#ffeedb', 0.11, 0.135),
    guard = mat('#ffefdb', 0.055, 0.21)
  // The neck and pickups cast a soft contact shadow over the clear coat.
  const shade = document.createElement('canvas')
  shade.width = 1024
  shade.height = 640
  const coat = shade.getContext('2d')!
  const falloff = coat.createRadialGradient(140, 44, 20, 380, 264, 675)
  falloff.addColorStop(0, '#fffdfa')
  falloff.addColorStop(0.55, '#dcc7b0')
  falloff.addColorStop(1, '#89684f')
  coat.fillStyle = falloff
  coat.fillRect(0, 0, 1024, 640)
  coat.filter = 'blur(15px)'
  coat.fillStyle = '#1a0c08c0'
  coat.fillRect(10, 255, 216, 181)
  coat.fillStyle = '#160d0875'
  for (const x of [1464, 1595, 1720]) coat.fillRect(x - 1223, 243, 50, 179)
  coat.fillRect(566, 244, 86, 177)
  const shading = new T.CanvasTexture(shade)
  shading.repeat.set(1 / 1024, 1 / 640)
  shading.offset.set(-1200 / 1024, 0.5)
  shading.colorSpace = T.SRGBColorSpace
  maps.push(shading)
  varnish.map = guard.map = shading
  const brass = mat('#ddd0a4', 0.77, 0.22)
  function screw(x: number, y: number, z: number, r = 5) {
    disc(black, x, y, z, r, 0.9)
    disc(chrome, x, y, z + 1, r * 0.87, 2)
    ring(steel, x, y, z + 2, r * 0.65, r * 0.19)
    for (const a of [0, Math.PI / 2])
      add(black, new T.BoxGeometry(r, 1.3, 0.5).rotateZ(a + 0.65), x, y, z + 2.22)
  }

  // Double-cutaway body with a rounded lacquer edge. The horns continue behind
  // the neck, so the full-instrument camera can tilt without exposing a seam.
  const body = new T.Shape()
  body.moveTo(1330, 189)
  body.bezierCurveTo(1368, 223, 1449, 208, 1540, 171)
  body.bezierCurveTo(1630, 136, 1697, 176, 1792, 232)
  body.bezierCurveTo(1950, 323, 2152, 266, 2152, 7)
  body.bezierCurveTo(2152, -245, 1962, -320, 1775, -234)
  body.bezierCurveTo(1678, -190, 1605, -162, 1518, -193)
  body.bezierCurveTo(1411, -239, 1303, -247, 1287, -223)
  body.bezierCurveTo(1269, -201, 1301, -205, 1332, -199)
  body.bezierCurveTo(1427, -194, 1438, -105, 1354, -85)
  body.lineTo(1354, 70)
  body.bezierCurveTo(1408, 94, 1400, 145, 1342, 147)
  body.bezierCurveTo(1305, 149, 1306, 167, 1330, 189)
  extrude(varnish, body, -28, 90, 17)
  const pickguard = new T.Shape()
  pickguard.moveTo(1396, 80)
  pickguard.bezierCurveTo(1392, 154, 1547, 139, 1665, 137)
  pickguard.bezierCurveTo(1720, 136, 1900, 182, 1923, 110)
  pickguard.bezierCurveTo(1942, 62, 1826, 129, 1824, 52)
  pickguard.lineTo(1824, -78)
  pickguard.bezierCurveTo(1824, -107, 1896, -115, 1884, -169)
  pickguard.bezierCurveTo(1867, -217, 1706, -172, 1584, -148)
  pickguard.bezierCurveTo(1490, -133, 1395, -215, 1358, -215)
  pickguard.bezierCurveTo(1434, -188, 1422, -112, 1396, -86)
  pickguard.closePath()
  extrude(black, pickguard, -26, 2, 1)
  extrude(guard, pickguard, -23, 3, 0.55)
  for (const [x, y] of [
    [1427, 104],
    [1498, 124],
    [1624, 123],
    [1763, 137],
    [1901, 123],
    [1863, -166],
    [1705, -162],
    [1552, -137],
    [1422, -157],
    [1427, -104],
  ])
    screw(x, y, -22)
  for (const x of [1464, 1595, 1720]) {
    block(black, x, 0, -21, 53, 195, 5, 2)
    block(nutMaterial, x, 0, -9, 49, 191, 24, 11)
    for (let s = 0; s < 6; s++) {
      disc(black, x, stringY(x, s), 3.6, 7.3, 1.6)
      disc(chrome, x, stringY(x, s), 5, 5.8, 2.8)
      ring(steel, x, stringY(x, s), 6.1, 4.3, 1.1)
    }
    for (const y of [-106, 106]) screw(x, y, -21, 5.2)
  }
  block(chrome, 1804, 0, -8, 81, 194, 21, 6)
  block(black, 1805, 0, 2, 64, 192, 7, 2)
  for (let s = 0; s < 6; s++) {
    const y = stringY(bridge, s)
    block(steel, 1810, y, 8, 56, 27, 10, 2)
    block(chrome, bridge, y, 13, 16, 27, 10, 3)
    rod(chrome, 1818, y, 12, 1842, y, 12, 3.3)
    screw(1830, y, 14, 4)
  }
  for (const [x, y] of [
    [1776, -130],
    [1689, -113],
    [1603, -108],
  ]) {
    disc(nutMaterial, x, y, -21, 19, 5)
    disc(nutMaterial, x, y, -12, 16, 15, 36)
    ring(chrome, x, y, -4, 13.6, 1.2)
    block(ink, x, y + 8, -4, 1.8, 7, 1, 0.45)
  }
  block(steel, 1958, -148, -25, 124, 56, 14, 6, 0.4)
  block(black, 1958, -148, -16, 98, 44, 9, 4, 0.4)
  disc(chrome, 1935, -158, -11, 13, 6)
  disc(black, 1935, -158, -7, 7, 2)
  rod(chrome, 2152, 0, -70, 2185, 0, -70, 7)
  rod(chrome, 2180, 0, -70, 2189, 0, -70, 13)
  rod(chrome, 1308, 163, -68, 1281, 160, -68, 6)
  rod(chrome, 1289, 161, -68, 1282, 160, -68, 11)

  const head = new T.Shape()
  head.moveTo(380, 65)
  head.bezierCurveTo(337, 65, 354, 112, 302, 105)
  head.lineTo(72, 53)
  head.bezierCurveTo(8, 37, -1, -80, 55, -82)
  head.bezierCurveTo(85, -84, 94, -54, 135, -69)
  head.bezierCurveTo(187, -88, 212, -136, 266, -80)
  head.bezierCurveTo(296, -55, 321, -67, 380, -67)
  head.closePath()
  extrude(maple, head, -8, 49, 5)
  const neck = new T.Shape()
  neck.moveTo(325, 63)
  neck.lineTo(1407, 87)
  neck.lineTo(1407, -87)
  neck.lineTo(304, -64)
  neck.closePath()
  extrude(ebony, neck, -19, 43, 8)
  extrude(ebony, neck, 0, 21, 3)
  block(nutMaterial, nut, 0, -4, 12, 144, 25, 3)
  for (let f = 1; f <= count; f++) {
    const x = fretX(f, count)
    const edge = 66 + (22 * (x - nut)) / (end - nut)
    block(steel, x, 0, 0.3, 6, edge * 2, 5, 2.45)
    rod(chrome, x, -edge, 2.9, x, edge, 2.9, 3.0)
    if ([0, 3, 5, 7, 9].includes(f % 12)) {
      const mid = (x + fretX(f - 1, count)) / 2
      for (const y of f % 12 === 0 ? [stringY(mid, 1), stringY(mid, 4)] : [0]) {
        disc(black, mid, y, 0.2, 8, 0.5)
        disc(pearl, mid, y, 0.65, 7.4, 0.75)
      }
    }
  }
  const stamp = document.createElement('canvas')
  stamp.width = 512
  stamp.height = 136
  const ctx = stamp.getContext('2d')!
  ctx.fillStyle = '#190f09'
  ctx.beginPath()
  ctx.moveTo(4, 56)
  ctx.bezierCurveTo(5, 19, 124, -8, 116, 44)
  ctx.bezierCurveTo(103, 120, 70, 146, 46, 120)
  ctx.bezierCurveTo(19, 97, 1, 76, 4, 56)
  ctx.fill()
  ctx.save()
  ctx.rotate(-0.2)
  ctx.clearRect(18, 62, 9, 22)
  ctx.clearRect(37, 57, 10, 42)
  ctx.clearRect(57, 53, 9, 30)
  ctx.restore()
  ctx.font = 'italic 900 105px ' + getComputedStyle(document.documentElement).fontFamily
  ctx.fillText('FretLab', 136, 102, 370)
  const label = new T.CanvasTexture(stamp)
  label.colorSpace = T.SRGBColorSpace
  label.anisotropy = 4
  maps.push(label)
  const logo = mat('#ffffff')
  logo.map = label
  logo.transparent = true
  logo.depthWrite = false
  const plane = new T.PlaneGeometry(143, 36)
  add(logo, plane.rotateZ(0.025), 183, -48, -6.9)

  const wires: {
    mesh: T.Mesh<T.CylinderGeometry, T.MeshStandardMaterial>
    rest: Float32Array
    start: number
    x: number
    lit: boolean
  }[] = []
  for (let s = 0; s < 6; s++) {
    const x = 291 - 43.8 * s,
      y = 67 - 10 * s
    const r = [0.75, 0.95, 1.12, 1.37, 1.55, 1.78][s]
    const z = wireZ(s)
    const sy = stringY(nut, s)
    const alloy = mat(s < 3 ? '#f9f6ef' : '#eedcbd', 0.78, 0.31)
    rod(steel, x - 1, y + 16, -28, x - 11, y + 58, -28, 6)
    rod(chrome, x - 7, y + 39, -28, x - 9, y + 49, -28, 8)
    const key = new RoundedBoxGeometry(36, 25, 20, 5, 7.5)
    const face = key.getAttribute('position')
    const normals = key.getAttribute('normal')
    const normal = new T.Vector3()
    for (let i = 0; i < face.count; i++) {
      const a = face.getX(i)
      face.setZ(i, face.getZ(i) + (1 - (a * a) / 324) * 4.7)
      normal.fromBufferAttribute(normals, i)
      normal.x += ((9.4 * a) / 324) * normal.z
      normal.normalize()
      normals.setXYZ(i, normal.x, normal.y, normal.z)
    }
    add(chrome, key.rotateZ(0.22), x - 13, y + 64, -28)
    disc(steel, x, y, -7, 18, 4)
    ring(chrome, x, y, -3, 14, 3.3)
    disc(chrome, x, y, 1, 13.5, 9, 6)
    disc(steel, x, y, 7, 9, 9)
    ring(brass, x, y, 10, 8.5, 1.6)
    ring(steel, x, y, 13, 8.5, 1.4)
    disc(chrome, x, y, 15.8, 8.6, 4)
    ring(chrome, x, y, 18, 7.1, 1.4)
    disc(ink, x, y, 18, 5.9, 1)
    rod(alloy, x, y - 4, 10, nut, sy, z, r * 0.93)
    const g = new T.CylinderGeometry(r, r, bridge - nut, 10, 62, true)
    g.rotateZ(-Math.PI / 2).translate((bridge + nut) * 0.5, 0, z)
    const pos = g.getAttribute('position')
    for (let v = 0; v < pos.count; v++) {
      const u = pos.getX(v)
      pos.setY(v, pos.getY(v) + stringY(u, s))
      pos.setZ(v, pos.getZ(v) + ((u - nut) / (bridge - nut)) * (18 + r - z))
    }
    const wire = new T.Mesh(g, alloy)
    wire.castShadow = true
    group.add(wire)
    wires.push({ mesh: wire, rest: new Float32Array(pos.array), start: -Infinity, x: nut, lit: false })
    rod(black, nut, sy - 2, 0.8, end, stringY(end, s) - 2, 0.8, r * 0.92)
  }
  for (const [m, geos] of parts) {
    const geo = mergeGeometries(geos)
    for (const g of geos) g.dispose()
    const mesh = new T.Mesh(geo, m)
    mesh.castShadow = !m.transparent
    mesh.receiveShadow = true
    group.add(mesh)
  }
  function vibrate(now: number) {
    let animating = false
    for (const w of wires) {
      if (w.start === -Infinity) continue
      const t = (now - w.start) / 1000
      const amp = t < 0.54 ? Math.exp(-6 * t) : 0
      w.mesh.material.emissive.setHex(0xc6ff48).multiplyScalar(amp + (w.lit ? 0.45 : 0))
      const pos = w.mesh.geometry.getAttribute('position')
      const displacement = Math.sin(t * 94) * 4 * amp
      for (let i = 0; i < pos.count; i++) {
        const u = Math.max(0, (w.rest[3 * i] - w.x) / (bridge - w.x))
        pos.setY(i, w.rest[i * 3 + 1] + displacement * Math.sin(u * Math.PI))
      }
      pos.needsUpdate = true
      if (!amp) w.start = -Infinity
      else animating = true
    }
    return animating
  }
  return {
    group,
    vibrate,
    lightStrings(strings: number[]) {
      wires.forEach((wire, i) => {
        wire.lit = strings.includes(i)
        wire.mesh.material.emissive.setHex(0xc6ff48).multiplyScalar(wire.lit ? 0.45 : 0)
      })
      invalidate()
    },
    pluck: (s: number, f: number) => {
      wires[s].start = performance.now()
      wires[s].x = fretX(f, count)
      invalidate()
    },
    dispose() {
      group.children.forEach((mesh) => (mesh as T.Mesh).geometry.dispose())
      materials.forEach((m) => m.dispose())
      maps.forEach((t) => t.dispose())
    },
  }
}
