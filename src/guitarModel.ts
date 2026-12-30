import * as T from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// 2.2 model units per mm. Both guitars share a 650 mm scale.
export const nut = 366
export const bridge = 1796
export function fretX(f: number) {
  return nut + (bridge - nut) * (1 - 2 ** (-f / 12))
}
export const stringY = (x: number, s: number) => (2.5 - s) * (15.6 + (8.4 * (x - nut)) / (bridge - nut))
export const wireZ = (s: number) => 6.5 + s * 0.18
const edgeAt = (x: number) => 47 + ((x - nut) * 10) / 715

export function instrument(count: number, invalidate: () => void, kind: 'acoustic' | 'electric') {
  const acoustic = kind === 'acoustic'
  const end = fretX(count) + 10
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
    return solid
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
  const ebony = wood(new URL('./rosewood.webp', import.meta.url).href, 1240, 270, '#cdaf9f', acoustic ? 0.56 : 0.38)
  const chrome = mat('#fff8f0', 0.98, 0.115),
    steel = mat('#b6afa8', 0.94, 0.235)
  const nutMaterial = mat('#f6e7c9', 0.04, 0.25),
    pearl = mat('#eee5d2', 0.24, 0.27)
  const black = mat('#171312', 0.18, 0.36),
    ink = mat('#272220', 0, 0.5)
  const brass = mat('#ddd0a4', 0.77, 0.22)
  function screw(x: number, y: number, z: number, r = 5) {
    disc(black, x, y, z, r, 0.9)
    disc(chrome, x, y, z + 1, r * 0.87, 2)
    ring(steel, x, y, z + 2, r * 0.65, r * 0.19)
    for (const a of [0, Math.PI / 2])
      add(black, new T.BoxGeometry(r, 1.3, 0.5).rotateZ(a + 0.65), x, y, z + 2.22)
  }

  if (acoustic) steelStringBody()
  else electricBody()

  function electricBody() {
    const maple = wood(new URL('./maple.webp', import.meta.url).href, 480, 280, '#eff3e8', 0.49)
    const varnish = mat('#ffeedb', 0.11, 0.135),
      guard = mat('#ffefdb', 0.055, 0.21)
    // The neck and pickups cast a soft contact shadow over the clear coat.
    const shade = document.createElement('canvas')
    shade.width = 1200
    shade.height = 760
    const coat = shade.getContext('2d')!
    const falloff = coat.createRadialGradient(140, 44, 20, 380, 264, 675)
    falloff.addColorStop(0, '#fffdfa')
    falloff.addColorStop(0.55, '#dcc7b0')
    falloff.addColorStop(1, '#89684f')
    coat.fillStyle = falloff
    coat.fillRect(0, 0, 1200, 760)
    coat.filter = 'blur(15px)'
    coat.fillStyle = '#1a0c08c0'
    coat.fillRect(214, 323, end - 1254, 141)
    coat.fillStyle = '#160d0875'
    for (const x of [1486, 1600, 1716]) coat.fillRect(x - 1061, 310, 43, 155)
    coat.fillRect(726, 301, 86, 168)
    const shading = new T.CanvasTexture(shade)
    shading.repeat.set(1 / 1200, 1 / 760)
    shading.offset.set(-1040 / 1200, 0.5)
    shading.colorSpace = T.SRGBColorSpace
    maps.push(shading)
    varnish.map = guard.map = shading

    // The long horn reaches back above the twelfth fret. The neck heel fits
    // inside the pocket, with clearance for both cutaways and a 24th fret.
    const body = new T.Shape()
    body.moveTo(1075, 238)
    body.bezierCurveTo(1081, 284, 1189, 308, 1363, 250)
    body.bezierCurveTo(1554, 188, 1659, 340, 1860, 340)
    body.bezierCurveTo(2040, 340, 2181, 252, 2181, 0)
    body.bezierCurveTo(2181, -249, 2041, -340, 1856, -340)
    body.bezierCurveTo(1699, -340, 1586, -201, 1438, -224)
    body.bezierCurveTo(1311, -244, 1242, -248, 1202, -203)
    body.bezierCurveTo(1179, -176, 1194, -153, 1238, -155)
    body.bezierCurveTo(1374, -163, 1370, -62, 1324, -59)
    body.lineTo(1260, -58)
    body.lineTo(1260, 60)
    body.bezierCurveTo(1311, 109, 1234, 163, 1145, 176)
    body.bezierCurveTo(1096, 184, 1073, 207, 1075, 238)
    extrude(varnish, body, -22, 99, 17)
    const pickguard = new T.Shape()
    pickguard.moveTo(1338, 62)
    pickguard.bezierCurveTo(1340, 193, 1158, 179, 1112, 236)
    pickguard.bezierCurveTo(1226, 246, 1396, 183, 1510, 171)
    pickguard.bezierCurveTo(1683, 151, 1836, 220, 1917, 151)
    pickguard.bezierCurveTo(1970, 100, 1818, 112, 1818, 54)
    pickguard.lineTo(1818, -76)
    pickguard.bezierCurveTo(1872, -104, 1858, -224, 1745, -215)
    pickguard.bezierCurveTo(1626, -206, 1492, -174, 1253, -199)
    pickguard.bezierCurveTo(1365, -176, 1410, -115, 1338, -62)
    pickguard.closePath()
    extrude(black, pickguard, -20, 2, 1)
    extrude(guard, pickguard, -17, 3, 0.55)
    for (const [x, y] of [
      [1169, 223],
      [1326, 177],
      [1479, 150],
      [1653, 157],
      [1888, 143],
      [1806, -176],
      [1626, -181],
      [1452, -159],
      [1338, -188],
      [1384, -89],
    ])
      screw(x, y, -16)
    for (const x of [1486, 1600, 1716]) {
      block(black, x, 0, -15, 46, 162, 5, 2)
      block(nutMaterial, x, 0, -6, 42, 158, 20, 9)
      for (let s = 0; s < 6; s++) {
        const y = stringY(x, s)
        disc(black, x, y, 4, 6.3, 1.6)
        disc(chrome, x, y, 5, 5.2, 2.8)
        ring(steel, x, y, 6.1, 4.3, 0.8)
      }
      for (const y of [-91, 91]) screw(x, y, -15, 5.2)
    }
    block(chrome, 1809, 0, -7, 89, 169, 23, 6)
    block(black, 1810, 0, 4, 71, 149, 5, 2)
    for (let s = 0; s < 6; s++) {
      const y = stringY(bridge, s)
      block(steel, 1810, y, 7, 56, 22, 9, 2)
      block(chrome, bridge, y, 10, 14, 22, 7, 3)
      rod(chrome, 1818, y, 12, 1842, y, 12, 3.3)
      screw(1830, y, 14, 4)
    }
    for (const [x, y] of [
      [1783, -124],
      [1708, -150],
      [1638, -139],
    ]) {
      disc(nutMaterial, x, y, -14, 22, 5)
      disc(nutMaterial, x, y, -4, 17, 17, 36)
      ring(chrome, x, y, 5, 13.6, 1.2)
      block(ink, x, y + 8, 5, 1.8, 7, 1, 0.45)
    }
    block(steel, 1948, -172, -19, 132, 60, 14, 6, 0.45)
    block(black, 1948, -172, -11, 101, 44, 9, 4, 0.45)
    disc(chrome, 1925, -184, -5, 13, 6)
    disc(black, 1925, -184, -1, 7, 2)
    rod(chrome, 2191, 0, -70, 2208, 0, -70, 7)
    rod(chrome, 2204, 0, -70, 2212, 0, -70, 12)
    rod(chrome, 1064, 218, -69, 1046, 212, -69, 6)
    rod(chrome, 1049, 213, -69, 1043, 211, -69, 11)

    const head = new T.Shape()
    head.moveTo(369, 43)
    head.bezierCurveTo(330, 43, 335, 84, 285, 72)
    head.lineTo(65, -2)
    head.bezierCurveTo(4, -19, 3, -101, 55, -105)
    head.bezierCurveTo(104, -109, 116, -72, 151, -74)
    head.bezierCurveTo(211, -77, 244, -124, 277, -68)
    head.bezierCurveTo(295, -40, 318, -41, 369, -43)
    head.closePath()
    extrude(maple, head, -8, 43, 5)
  }

  function steelStringBody() {
    const binding = mat('#f1d8a6', 0.03, 0.42)
    const sides = mat('#592819', 0.03, 0.42)
    const body = new T.Shape()
    body.moveTo(1165, 0)
    body.bezierCurveTo(1165, 194, 1223, 336, 1386, 336)
    body.bezierCurveTo(1474, 336, 1537, 260, 1615, 260)
    body.bezierCurveTo(1706, 260, 1774, 447, 1951, 447)
    body.bezierCurveTo(2143, 447, 2264, 278, 2264, 0)
    body.bezierCurveTo(2264, -278, 2143, -447, 1951, -447)
    body.bezierCurveTo(1774, -447, 1706, -260, 1615, -260)
    body.bezierCurveTo(1537, -260, 1474, -336, 1386, -336)
    body.bezierCurveTo(1223, -336, 1165, -194, 1165, 0)
    body.closePath()

    // The real recess gives the soundhole parallax. Only the back slopes,
    // from 100 mm at the neck joint to 118 mm at the tail.
    const hole = 1464
    disc(mat('#100805', 0, 0.96), hole, 0, -229, 179, 3, 64)
    body.holes.push(new T.Path().absarc(hole, 0, 170, 0, 2 * Math.PI, false))
    const ribs = extrude(sides, body, -24, 253, 6).getAttribute('position')
    for (let i = 0; i < ribs.count; i++) {
      const z = ribs.getZ(i)
      ribs.setZ(i, z + ((-24 - z) / 253) * 40 * ((2270 - ribs.getX(i)) / 1111))
    }
    body.holes[0] = new T.Path().absarc(hole, 0, 108, 0, 2 * Math.PI, false)
    extrude(binding, body, -17, 12, 5)
    const top = mat('#fff6ed', 0.02, 0.46)
    top.map = soundboard(body, hole)
    maps.push(top.map)
    add(top, new T.ShapeGeometry(body, 24), 0, 0, -16.7)
    ring(black, hole, 0, -17, 108, 1.6)
    ring(brass, hole, 0, -17, 131, 1.7)

    const guard = new T.Shape()
    guard.moveTo(1332, -83)
    guard.bezierCurveTo(1411, -173, 1532, -164, 1589, -77)
    guard.bezierCurveTo(1620, -30, 1706, -60, 1706, -142)
    guard.bezierCurveTo(1706, -251, 1596, -257, 1488, -216)
    guard.bezierCurveTo(1416, -188, 1363, -138, 1332, -83)
    const shell = mat('#f4e5d9', 0.01, 0.58)
    shell.map = tortoiseshell()
    maps.push(shell.map)
    extrude(shell, guard, -13.5, 3, 1)

    // Rosewood belly bridge, bone saddle and six individual pin holes.
    const foot = new T.Shape()
    foot.moveTo(1771, 163)
    foot.lineTo(1812, 163)
    foot.bezierCurveTo(1816, 98, 1863, 107, 1863, 0)
    foot.bezierCurveTo(1863, -107, 1816, -98, 1812, -163)
    foot.lineTo(1771, -163)
    foot.closePath()
    extrude(ebony, foot, 3, 20, 3)
    block(nutMaterial, bridge, 0, 8, 7, 155, 11, 2)
    for (let s = 0; s < 6; s++) {
      const y = stringY(bridge, s)
      const x = bridge + 36 - 0.0018 * y * y
      disc(black, x, y, 4, 9, 2)
      disc(pearl, x, y, 7, 7.5, 6)
      disc(black, x, y, 10, 3.2, 1)
      rod(brass, bridge, y, 14, x - 6, y, 4, 0.85 + s * 0.16)
    }
    block(sides, 1151, 0, -109, 121, 101, 184, 33)
    rod(chrome, 2266, 0, -147, 2279, 0, -147, 7)
    rod(steel, 2276, 0, -147, 2283, 0, -147, 12)

    const head = new T.Shape()
    head.moveTo(367, 43)
    head.bezierCurveTo(325, 43, 332, 77, 294, 77)
    head.lineTo(5, 88)
    head.bezierCurveTo(-27, 87, 17, 50, -8, 0)
    head.bezierCurveTo(17, -50, -27, -87, 5, -88)
    head.lineTo(294, -77)
    head.bezierCurveTo(332, -77, 325, -43, 367, -43)
    head.closePath()
    extrude(sides, head, -14, 36, 6)
    extrude(binding, head, -8.5, 6, 3)
    add(ebony, new T.ShapeGeometry(head, 24), 0, 0, -8)
    for (const sign of [-1, 1]) {
      rod(binding, nut, sign * 46, -4, end, sign * (edgeAt(end) - 1), -4, 1.9)
    }
  }

  const neck = new T.Shape()
  neck.moveTo(nut - 7, 44)
  neck.lineTo(end - 2, edgeAt(end) - 2)
  neck.lineTo(end - 2, 2 - edgeAt(end))
  neck.lineTo(nut - 7, -44)
  neck.closePath()
  // The neck heel ends at the body; the fingerboard alone overhangs the top.
  const heel = acoustic ? 1160 : 1320
  const shaft = new T.Shape()
  shaft.moveTo(326, 30)
  shaft.lineTo(heel, edgeAt(heel) - 13)
  shaft.lineTo(heel, 13 - edgeAt(heel))
  shaft.lineTo(326, -30)
  shaft.closePath()
  extrude(ebony, shaft, -13, 37, 13)
  extrude(ebony, neck, 0, 17, 2)
  block(nutMaterial, nut, 0, -4, 10, 95, 20, 2)
  for (let f = 1; f <= count; f++) {
    const x = fretX(f)
    const edge = edgeAt(x) - 1
    block(steel, x, 0, 0.3, 4.6, edge * 2, 3, 1.4)
    rod(chrome, x, -edge, 1.35, x, edge, 1.35, 2.15)
    if ([0, 3, 5, 7, 9].includes(f % 12)) {
      const mid = (x + fretX(f - 1)) / 2
      for (const y of f % 12 === 0 ? [stringY(mid, 1), stringY(mid, 4)] : [0]) {
        if (acoustic) {
          add(pearl, new T.BoxGeometry(10, 10, 0.9).rotateZ(Math.PI / 4), mid, y, 0.5)
        } else {
          disc(black, mid, y, 0.2, 7.2, 0.5)
          disc(pearl, mid, y, 0.65, 6.5, 0.75)
        }
      }
    }
  }
  const stamp = document.createElement('canvas')
  stamp.width = 512
  stamp.height = 136
  const ctx = stamp.getContext('2d')!
  ctx.fillStyle = acoustic ? '#fff0c5' : '#190f09'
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
  const plane = new T.PlaneGeometry(132, 33)
  if (acoustic) add(logo, plane, 97, 0, -6.9)
  else add(logo, plane.rotateZ(0.12), 173, -51, -6.9)

  let winding: T.DataTexture | undefined
  if (acoustic) {
    // The winding runs across the bronze bass strings and softens with distance.
    winding = new T.DataTexture(new Uint8Array([
      255, 255, 255, 255, 210, 210, 210, 255, 88, 88, 88, 255, 163, 163, 163, 255,
    ]), 1, 4)
    winding.wrapT = T.RepeatWrapping
    winding.repeat.y = 380
    winding.magFilter = T.LinearFilter
    winding.minFilter = T.LinearMipmapLinearFilter
    winding.generateMipmaps = true
    winding.needsUpdate = true
    maps.push(winding)
  }

  const wires: {
    mesh: T.Mesh<T.CylinderGeometry, T.MeshStandardMaterial>
    rest: Float32Array
    start: number
    x: number
    lit: boolean
  }[] = []
  for (let s = 0; s < 6; s++) {
    const side = acoustic && s >= 3 ? -1 : 1
    const post = Math.min(s, 5 - s)
    const x = acoustic ? 280 - 84 * post : 292 - 44 * s
    const y = acoustic ? side * (54 + post) : 46 - 15.6 * s
    const r = (acoustic ? [0.7, 0.85, 1.08, 1.28, 1.47, 1.68] : [0.64, 0.79, 0.91, 1.14, 1.32, 1.55])[s]
    const z = wireZ(s)
    const sy = stringY(nut, s)
    const alloy = mat(s < 3 ? '#f9f6ef' : '#eedcbd', 0.78, 0.31)
    if (winding && s >= 2) {
      alloy.map = winding
      alloy.color.set('#ffc288')
      alloy.metalness = 0.62
    }
    if (acoustic) {
      rod(steel, x, y + side * 16, -28, x, y + side * 59, -28, 6)
      rod(chrome, x, y + side * 32, -28, x, y + side * 46, -28, 9)
    } else {
      rod(steel, x - 1, y + 16, -28, x - 11, y + 58, -28, 6)
      rod(chrome, x - 7, y + 39, -28, x - 9, y + 49, -28, 8)
    }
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
    if (acoustic) add(chrome, key.rotateZ(-side * 0.05), x, y + side * 58, -28)
    else add(chrome, key.rotateZ(0.22), x - 13, y + 64, -28)
    disc(steel, x, y, -7, 18, 4)
    ring(chrome, x, y, -3, 14, 3.3)
    disc(chrome, x, y, 1, 13.5, 9, 6)
    disc(steel, x, y, 7, 9, 9)
    ring(brass, x, y, 10, 8.5, 1.6)
    ring(steel, x, y, 13, 8.5, 1.4)
    disc(chrome, x, y, 15.8, 8.6, 4)
    ring(chrome, x, y, 18, 7.1, 1.4)
    disc(ink, x, y, 18, 5.9, 1)
    rod(alloy, x, y - side * (acoustic ? 8 : 4), 10, nut, sy, z, r * 0.93)
    const g = new T.CylinderGeometry(r, r, bridge - nut, 10, 62, true)
    g.rotateZ(-Math.PI / 2).translate((bridge + nut) * 0.5, 0, z)
    const pos = g.getAttribute('position')
    for (let v = 0; v < pos.count; v++) {
      const u = pos.getX(v)
      pos.setY(v, pos.getY(v) + stringY(u, s))
      pos.setZ(v, pos.getZ(v) + ((u - nut) / (bridge - nut)) * (13.5 + r - z))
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
      wires[s].x = fretX(f)
      invalidate()
    },
    dispose() {
      group.children.forEach((mesh) => (mesh as T.Mesh).geometry.dispose())
      materials.forEach((m) => m.dispose())
      maps.forEach((t) => t.dispose())
    },
  }
}

// Both the extruded shapes and the soundboard use the model's X/Y as UVs.
function soundboard(body: T.Shape, hole: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1152
  canvas.height = 928
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(1, 0, 0, -1, -1140, 464)
  const finish = ctx.createRadialGradient(1560, 138, 40, 1692, 0, 666)
  finish.addColorStop(0, '#ffdb97')
  finish.addColorStop(0.65, '#efba71')
  finish.addColorStop(1, '#c78142')
  ctx.fillStyle = finish
  ctx.fillRect(1140, -464, 1152, 928)
  // Mirrored quarter-sawn grain across the centre seam.
  for (let y = 0; y < 457; y += 2.8 + 0.9 * Math.sin(y * 1.6)) {
    ctx.lineWidth = 1.2 + 0.5 * Math.sin(y * 0.8)
    ctx.strokeStyle = y % 7 < 2 ? '#fff4c83b' : '#65300d26'
    ctx.beginPath()
    for (const sign of [-1, 1]) {
      const h = y * sign
      ctx.moveTo(1080, h)
      ctx.quadraticCurveTo(1650, h + 2 * Math.sin(y * 0.07), 2300, h * 1.018)
    }
    ctx.stroke()
  }
  ctx.beginPath()
  for (const p of body.getPoints(24)) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  for (const [width, color] of [[14, '#331806'], [10, '#ffde9f'], [6, '#291400']] as const) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  ctx.filter = 'blur(9px)'
  ctx.fillStyle = '#401608aa'
  ctx.fillRect(1140, -74, 218, 139)
  ctx.fillRect(1767, -158, 77, 298)
  ctx.filter = 'none'
  ctx.translate(hole, 0)
  for (const [radius, color] of [
    [140, '#582c16'], [137, '#ffedba'], [134, '#341708'], [122, '#fee8bd'],
    [119, '#411e10'], [116, '#ffc178'], [112, '#2d190e'],
  ] as const) {
    ctx.beginPath()
    ctx.arc(0, 0, radius, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }
  for (let i = 0; i < 96; i++) {
    ctx.rotate(Math.PI / 48)
    ctx.fillStyle = i % 2 ? '#d6974c' : '#e8dfbc'
    ctx.beginPath()
    ctx.moveTo(123, 0)
    ctx.lineTo(128, 3)
    ctx.lineTo(133, 0)
    ctx.lineTo(128, -3)
    ctx.fill()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.repeat.set(1 / 1152, 1 / 928)
  texture.offset.set(-1140 / 1152, 0.5)
  texture.anisotropy = 4
  return texture
}

function tortoiseshell() {
  const canvas = document.createElement('canvas')
  canvas.width = 336
  canvas.height = 180
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#25100c'
  ctx.fillRect(0, 0, 336, 180)
  for (let i = 0; i < 240; i++) {
    const x = 168 + 164 * Math.sin(i * 91.63)
    const y = 90 + 90 * Math.cos(i * 35.7)
    const r = 10 + 6 * Math.sin(i)
    const fleck = ctx.createRadialGradient(x, y, 0, x, y, r)
    fleck.addColorStop(0, i % 4 ? '#97331f99' : '#ee8944aa')
    fleck.addColorStop(1, '#51170a00')
    ctx.fillStyle = fleck
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.repeat.set(1 / 390, 1 / 199)
  texture.offset.set(-1326 / 390, 251 / 199)
  return texture
}
