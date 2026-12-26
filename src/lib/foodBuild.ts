import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BuiltFood } from './model3d'

/**
 * 납품 모형이 없는 식품을 코드로 빚는다(딸기·귤·키위·고구마·쌈채소). 납품 모형과 같은 둥글둥글한 화풍,
 * 바닥은 y=0, 가운데가 원점, 가로 0.8·높이 0.62 이하. 색과 윤기는 foodFinish 의 표를 따른다
 */

const mat = (name: string, color: string, extra: THREE.MeshStandardMaterialParameters = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, ...extra })
  m.name = name
  return m
}
const LEAF = '#3f8f45'

/** 공을 주물러서: (위도 0=위~1=아래, 경도) → 반지름 배율과 y */
function blob(shape: (v: number, a: number) => [r: number, y: number], seg = 32, rings = 20) {
  const g = new THREE.SphereGeometry(1, seg, rings)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const v = Math.acos(THREE.MathUtils.clamp(p.getY(i), -1, 1)) / Math.PI
    const a = Math.atan2(p.getZ(i), p.getX(i))
    const [r, y] = shape(v, a)
    p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r)
  }
  return smooth(g)
}

/** 이음매에서 갈라진 법선을 붙인다 */
function smooth(g: THREE.BufferGeometry) {
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  const p = g.attributes.position
  const n = g.attributes.normal
  const sum = new Map<string, THREE.Vector3>()
  const key = (i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`
  for (let i = 0; i < p.count; i++) {
    const k = key(i)
    sum.set(k, (sum.get(k) ?? new THREE.Vector3()).add(new THREE.Vector3().fromBufferAttribute(n, i)))
  }
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i))!.clone().normalize()
    n.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

/** 잎 한 장: 뿌리가 원점, +x 로 뻗고 끝이 처진다 */
function leaf(len: number, wide: number, droop: number) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 4)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5
    const v = p.getY(i) * 2
    const w = Math.sin(Math.PI * Math.pow(u, 0.75)) * wide
    p.setXYZ(i, u * len, -droop * u * u + Math.abs(v) * w * 0.25, (v * w) / 2)
  }
  return smooth(g)
}

const place = (g: THREE.BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale = 1) =>
  g.clone().applyMatrix4(
    new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(scale, scale, scale)),
  )

/** 모형을 바닥(y=0)에 앉힌다 */
function seat(meshes: THREE.Mesh[]) {
  const g = new THREE.Group()
  g.add(...meshes)
  const box = new THREE.Box3().setFromObject(g)
  const c = box.getCenter(new THREE.Vector3())
  for (const m of meshes) m.geometry.translate(-c.x, -box.min.y, -c.z)
  return g
}

function strawberry() {
  const R = 0.17
  const H = 0.4
  // 위는 어깨가 둥글고 아래로 뾰족하게. radius(t): t 0=위
  const radius = (t: number) => R * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.72) * (1 - 0.12 * t)
  const body = blob((v) => [radius(v), H * (1 - v)], 28, 22)
  const seedShape = new THREE.OctahedronGeometry(0.0085).scale(0.7, 1.35, 0.5)
  seedShape.deleteAttribute('uv')
  const seeds: THREE.BufferGeometry[] = []
  for (let row = 0; row < 7; row++) {
    const t = 0.2 + row * 0.105
    const n = Math.max(4, Math.round((radius(t) / R) * 11))
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) / 2) / n) * Math.PI * 2
      seeds.push(place(seedShape, [Math.cos(a) * radius(t) * 1.005, H * (1 - t), Math.sin(a) * radius(t) * 1.005], [0, Math.PI / 2 - a, 0]))
    }
  }
  const seed = mergeGeometries(seeds)
  const one = leaf(0.15, 0.085, 0.045)
  const cap = mergeGeometries([
    ...Array.from({ length: 7 }, (_, i) => place(one, [0, H + 0.004, 0], [0, (i / 7) * Math.PI * 2, 0.12])),
    place(smooth(new THREE.CylinderGeometry(0.009, 0.012, 0.07, 8)), [0, H + 0.03, 0], [0, 0, 0.2]),
  ])
  // 하나는 세우고 둘은 눕혀서
  const spots: [[number, number, number], [number, number, number], number][] = [
    [[0, 0.03, -0.1], [0.12, 0, 0.1], 1.15],
    [[-0.12, 0.15, 0.17], [1.25, 0.5, 0.25], 0.92],
    [[0.2, 0.15, 0.12], [1.2, -0.55, -0.35], 0.86],
  ]
  const all = (g: THREE.BufferGeometry) => mergeGeometries(spots.map(([p, r, k]) => place(g, p, r, k)))
  return seat([
    new THREE.Mesh(all(body), mat('fruit', '#d41f33')),
    new THREE.Mesh(all(seed), mat('seed', '#f3d06a')),
    new THREE.Mesh(all(cap), mat('food_green', LEAF, { side: THREE.DoubleSide })),
  ])
}

function tangerine() {
  // 납작하고 꼭지 쪽이 살짝 들어간 귤, 옆면은 알맹이 결만큼 아주 옅게 울퉁불퉁
  const R = 0.225
  const body = blob((v, a) => {
    const s = Math.sin(v * Math.PI)
    const dimple = 0.045 * Math.exp(-Math.pow(v / 0.1, 2)) + 0.03 * Math.exp(-Math.pow((1 - v) / 0.1, 2)) * -1
    return [R * s * (1 + 0.012 * Math.cos(a * 9) * s), R * 0.8 * Math.cos(v * Math.PI) - dimple]
  }, 45, 24)
  const top = R * 0.8 - 0.045
  const star = smooth(new THREE.CylinderGeometry(0.03, 0.038, 0.014, 10))
  const stem = smooth(new THREE.CylinderGeometry(0.011, 0.013, 0.05, 8))
  const lf = leaf(0.19, 0.11, 0.05)
  return seat([
    new THREE.Mesh(mergeGeometries([place(body, [-0.15, 0.18, -0.05]), place(body, [0.21, 0.16, 0.1], [0.25, 0.7, -0.3], 0.88)]), mat('fruit', '#f28a16')),
    new THREE.Mesh(
      mergeGeometries([
        place(star, [-0.15, 0.18 + top + 0.004, -0.05]),
        place(stem, [-0.15, 0.18 + top + 0.028, -0.05]),
        place(lf, [-0.145, 0.18 + top + 0.045, -0.05], [0, -0.5, 0.35]),
        place(star, [0.21 + Math.sin(0.3) * top * 0.86, 0.16 + top * 0.83, 0.1 + Math.sin(0.25) * top * 0.86], [0.25, 0.7, -0.3], 0.88),
      ]),
      mat('food_green', LEAF, { side: THREE.DoubleSide }),
    ),
  ])
}

function kiwi() {
  const R = 0.2
  const L = 0.25
  const whole = blob((v) => [R * Math.sin(v * Math.PI), L * Math.cos(v * Math.PI)], 32, 20)
  // 반으로 자른 것: 아래쪽 반만 남기고, 자른 면은 색 고리로
  const half = smooth(new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(R, L, R))
  const rings: [number, string][] = [[0, '#f1f3cf'], [0.2, '#eef2c4'], [0.3, '#b9d765'], [0.5, '#8cc03a'], [0.8, '#79b52f'], [0.94, '#a5cf5a'], [0.955, '#7d5f35'], [1, '#7d5f35']]
  const face = new THREE.RingGeometry(0.0001, R, 40, 40)
  const p = face.attributes.position
  const col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const t = Math.hypot(p.getX(i), p.getY(i)) / R
    // 고리 사이 색을 이어서, 살 부분은 가운데서 뻗는 밝은 결
    let k = rings.findIndex(([at]) => at >= t - 1e-6)
    k = k < 1 ? 1 : k
    const [a0, c0] = rings[k - 1]
    const [a1, c1] = rings[k]
    const c = new THREE.Color(c0).lerp(new THREE.Color(c1), THREE.MathUtils.clamp((t - a0) / (a1 - a0), 0, 1))
    if (t > 0.3 && t < 0.94 && Math.cos(Math.atan2(p.getY(i), p.getX(i)) * 20) > 0.6) c.lerp(new THREE.Color('#d6e79a'), 0.45)
    col.set([c.r, c.g, c.b], i * 3)
  }
  face.setAttribute('color', new THREE.BufferAttribute(col, 3))
  face.deleteAttribute('uv')
  const seed = new THREE.OctahedronGeometry(0.0085).scale(1.6, 0.8, 0.5)
  seed.deleteAttribute('uv')
  const seeds = mergeGeometries(
    Array.from({ length: 26 }, (_, i) => {
      const a = (i / 26) * Math.PI * 2
      const r = R * (i % 2 ? 0.4 : 0.5)
      return place(seed, [Math.cos(a) * r, Math.sin(a) * r, 0.002], [0, 0, a])
    }),
  )
  // 자른 면이 앞(살짝 위)을 보게 세운다
  const at: [number, number, number] = [0.17, 0.2, 0.12]
  const tilt = -0.3
  const faceRot: [number, number, number] = [tilt, 0, 0]
  const n = new THREE.Vector3(0, 0, 0.001).applyEuler(new THREE.Euler(...faceRot))
  return seat([
    new THREE.Mesh(mergeGeometries([place(whole, [-0.17, 0.2, -0.06], [0, 0.35, Math.PI / 2 - 0.12]), place(half, at, [Math.PI / 2 + tilt, 0, 0])]), mat('skin', '#8a6a3c')),
    new THREE.Mesh(place(face, [at[0] + n.x, at[1] + n.y, at[2] + n.z], faceRot), mat('flesh', '#ffffff', { vertexColors: true })),
    new THREE.Mesh(place(seeds, at, faceRot), mat('seed', '#2a2018')),
  ])
}

function sweetPotato() {
  // 길쭉하고 양 끝이 가는 몸을 살짝 휘고 울퉁불퉁하게
  const make = (len: number, fat: number, bend: number, seed: number) => {
    const g = blob((v, a) => {
      const s = Math.pow(Math.sin(v * Math.PI), 0.62) * (1 - 0.3 * v)
      return [fat * s * (1 + 0.07 * Math.sin(a * 2 + v * 9 + seed) + 0.04 * Math.sin(a * 3 - v * 14 + seed)), len * (0.5 - v)]
    }, 28, 28)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + bend * Math.pow((p.getY(i) / len) * 2, 2))
    return smooth(g)
  }
  const a = place(make(0.7, 0.14, 0.05, 1), [-0.02, 0.14, -0.13], [0, 0.12, Math.PI / 2])
  const b = place(make(0.56, 0.125, -0.04, 4), [0.05, 0.125, 0.15], [0, 3.0, Math.PI / 2])
  return seat([new THREE.Mesh(mergeGeometries([a, b]), mat('skin', '#a3405a'))])
}

function lettuce() {
  // 둥근 잎을 바깥은 눕히고 안은 세워 겹친다. 가장자리만 완만하게 물결지고, 밑동은 희고 끝으로 갈수록 초록
  const geos: THREE.BufferGeometry[] = []
  const stem = new THREE.Color('#eef3cf')
  const midC = new THREE.Color('#b2d873')
  const layers: [n: number, len: number, wide: number, lift: number, edge: string][] = [
    [6, 0.41, 0.4, 0.84, '#5fa845'],
    [6, 0.42, 0.36, 1.12, '#79bb50'],
    [5, 0.4, 0.3, 1.38, '#a3d36c'],
  ]
  layers.forEach(([n, len, wide, lift, edge], li) => {
    const end = new THREE.Color(edge)
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(1, 1, 18, 16)
      const p = g.attributes.position
      const col = new Float32Array(p.count * 3)
      const turn = ((i + li * 0.5) / n) * Math.PI * 2 + li * 0.3
      for (let k = 0; k < p.count; k++) {
        // 끝으로 갈수록 촘촘히 나눠 잎끝이 반원으로 닫힌다
        const u = Math.sin(((p.getX(k) + 0.5) * Math.PI) / 2)
        const v = p.getY(k) * 2
        const w = (0.22 + 0.78 * THREE.MathUtils.smoothstep(u, 0, 0.55)) * wide * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, u - 0.45) / 0.55, 2)))
        const y = (v * w) / 2
        // 물결은 잎 가장자리를 따라 도는 각도로 잡아야 끝에서 주름이 뭉치지 않는다
        const rim = Math.max(v * v * v * v, Math.pow(u, 6))
        const wave = 0.014 * rim * Math.sin(Math.atan2(y, (u - 0.5) * len) * 5 + i * 1.7 + li)
        // 안쪽으로 오목하게 감싸고 끝은 바깥으로 둥글게 말린다
        const cup = v * v * w * 0.3
        const ang = lift - 0.3 * u * u
        const r = u * len
        p.setXYZ(k, Math.cos(ang) * r + 0.02 - (cup + wave) * Math.sin(ang), Math.sin(ang) * r + (cup + wave) * Math.cos(ang), y)
        const rib = Math.exp(-Math.pow(v / (0.13 * (1.15 - u)), 2)) * (1 - u * 0.8)
        const c = midC.clone().lerp(end, THREE.MathUtils.smoothstep(u, 0.25, 0.95)).lerp(stem, Math.max(rib * 0.85, 1 - THREE.MathUtils.smoothstep(u, 0.05, 0.4)))
        col.set([c.r, c.g, c.b], k * 3)
      }
      smooth(g)
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      geos.push(place(g, [0, 0, 0], [0, turn, 0]))
    }
  })
  return seat([new THREE.Mesh(mergeGeometries(geos), mat('leaf', '#ffffff', { vertexColors: true, side: THREE.DoubleSide }))])
}

const BUILD: Record<BuiltFood, () => THREE.Group> = { strawberry, tangerine, kiwi, 'sweet-potato': sweetPotato, lettuce }
const built = new Map<BuiltFood, THREE.Group>()

export function buildFood(name: BuiltFood): THREE.Group {
  let g = built.get(name)
  if (!g) built.set(name, (g = BUILD[name]()))
  return g
}
