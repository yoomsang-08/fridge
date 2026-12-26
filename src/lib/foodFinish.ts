import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { FoodModel } from './model3d'

/**
 * 식품 모형의 표면 마감. 납품 모형은 부위마다 단색이라, 불러온 뒤 한 번만
 * ① 각진 윤곽을 둥글게 나누고 ② 부위별로 색 번짐·결·점과 윤기를 입힌다.
 * 무늬는 셰이더로 그려서 그림 파일이 늘지 않고, 모든 식품이 셰이더 하나를 함께 쓴다. three 를 쓰니 3D 청크에서만 불러온다
 */

/** 부위 하나의 마감. 색은 sRGB hex, 세기는 0~1 */
export interface Finish {
  /** 바탕색. 없으면 모형 색 그대로 */
  c?: string
  /** 거칠기: 0.2 반들반들 ~ 0.9 보송보송 */
  r?: number
  /** 위쪽 번짐 [색, 세기, 시작 높이 0~1] */
  top?: [string, number, number]
  /** 아래쪽 번짐 [색, 세기, 끝 높이 0~1] */
  bot?: [string, number, number]
  /** 세로 결 [색, 세기, 줄 수]. 'x' 는 누워 있는 모형이라 결이 가로로 흐른다 */
  streak?: [string, number, number, 'x'?]
  /** 점·얼룩 [색, 세기, 촘촘함, 넓이 0~1] */
  spot?: [string, number, number, number]
  /** false 면 둥글리지 않는다(위에 얇은 무늬 조각이 얹혀 있어 부풀면 묻히는 부위) */
  round?: boolean
}

const GREEN: Finish = { r: 0.6, top: ['#5aa65a', 0.35, 0.3] }
const PLATE: Finish = { r: 0.35 }
const MEAT: Finish = { r: 0.38, spot: ['#f3c3b4', 0.35, 7, 0.3] }

/** 모형 → 부위(재질 이름, 뒤 번호는 뗀다) → 마감. '*' 는 나머지 부위 */
const FINISH: Partial<Record<FoodModel, Record<string, Finish>>> = {
  apple: { fruit: { c: '#c9242a', r: 0.24, top: ['#e2a83e', 0.7, 0.84], bot: ['#dd8a3a', 0.4, 0.16], streak: ['#e58a3c', 0.24, 22], spot: ['#f3d9a0', 0.4, 30, 0.12] }, stem: { r: 0.8 } },
  avocado: { skin: { c: '#66803a', r: 0.55, top: ['#8ba64e', 0.5, 0.6], spot: ['#8da65a', 0.5, 22, 0.25] } },
  tomato: { fruit: { c: '#d8301f', r: 0.2, top: ['#ee7a35', 0.55, 0.72] } },
  carrot: { carrot: { c: '#ee7a1c', r: 0.6, top: ['#d9621a', 0.35, 0.7], streak: ['#c9580f', 0.35, 5] } },
  onion: { skin: { c: '#d99a48', r: 0.34, top: ['#a8652a', 0.6, 0.65], bot: ['#efd9a8', 0.5, 0.25], streak: ['#a4602a', 0.6, 22] }, stem: { r: 0.8 } },
  potato: { skin: { c: '#c79a5c', r: 0.85, spot: ['#8a6234', 0.55, 13, 0.24], bot: ['#a67b45', 0.35, 0.3] } },
  chicken: { meat: { c: '#edb59a', r: 0.42, spot: ['#f8d8c4', 0.5, 9, 0.35], bot: ['#dd957e', 0.4, 0.5] }, bone: { r: 0.5 }, food_base: PLATE },
  duck: { meat: { c: '#b56a42', r: 0.3, top: ['#d18a55', 0.5, 0.6], bot: ['#8c4a2c', 0.45, 0.5] }, food_base: PLATE },
  pork: { meat: { c: '#cf4a52', r: 0.36, spot: ['#f0a9a4', 0.55, 8, 0.28], bot: ['#f3cfc2', 0.6, 0.35] }, marbling: { c: '#f7d9d0', r: 0.4 }, food_base: PLATE },
  fish: { fish: { c: '#7f9fb4', r: 0.22, top: ['#3f5f78', 0.75, 0.55], bot: ['#e8eef0', 0.8, 0.5], spot: ['#4f6f86', 0.35, 26, 0.25] }, tail: { r: 0.35 }, food_base: PLATE },
  egg: { egg: { c: '#e3bd94', r: 0.5, top: ['#f0d5b4', 0.5, 0.6], spot: ['#b98a5c', 0.4, 32, 0.12] }, carton: { r: 0.9, spot: ['#a9a59a', 0.25, 20, 0.35] } },
  tofu: { tofu: { r: 0.6, spot: ['#d9cfb4', 0.18, 20, 0.2] }, film: { r: 0.15 } },
  banana: { '#f2d24b': { c: '#f2ce3c', r: 0.42, top: ['#b7bd4a', 0.6, 0.82], bot: ['#a9b04a', 0.45, 0.12], spot: ['#7a5324', 0.6, 14, 0.1] }, '#1e6b52': { c: '#7a6a34', r: 0.7 } },
  broccoli: { '#4d8f45': { c: '#3f8a3c', r: 0.85, top: ['#6db454', 0.5, 0.5], spot: ['#255f2a', 0.6, 24, 0.38] }, '#1e6b52': { c: '#9cc46e', r: 0.6 } },
  corn: { '#f2c63a': { c: '#f3bf2b', r: 0.3, top: ['#f8dc75', 0.5, 0.7], spot: ['#d99a14', 0.35, 16, 0.3] }, '#1e6b52': { c: '#6ea64a', r: 0.65, streak: ['#a5c96f', 0.5, 18] } },
  cucumber: { '#4f9440': { c: '#3f8436', r: 0.32, streak: ['#8dba5a', 0.55, 14, 'x'], spot: ['#22561f', 0.45, 18, 0.2] }, '#1e6b52': { c: '#7fa04a', r: 0.6 } },
  garlic: { '*': { c: '#f0e7d6', r: 0.5, streak: ['#c9a9b4', 0.45, 14], bot: ['#d2bd98', 0.5, 0.16] } },
  grape: { '#6b4aa0': { c: '#5a3a92', r: 0.26, top: ['#8a6cc0', 0.35, 0.6], spot: ['#b7a6dc', 0.3, 9, 0.3] }, '#1e6b52': { c: '#4f8a3c', r: 0.6 } },
  'green-onion': { '#eee8d5': { r: 0.45, top: ['#a8cf7a', 0.8, 0.5], bot: ['#d9c9a0', 0.5, 0.1] }, '#1e6b52': { c: '#3f9148', r: 0.5, bot: ['#a8cf7a', 0.8, 0.3], streak: ['#6cb45a', 0.35, 16] } },
  kabocha: { '*': { c: '#d5832a', r: 0.5, streak: ['#f0b45e', 0.55, 12], bot: ['#b8661a', 0.35, 0.3] }, '#1e6b52': { c: '#8a8a55', r: 0.8 } },
  lemon: { '*': { c: '#f2cf22', r: 0.38, spot: ['#d3a70f', 0.4, 26, 0.28], top: ['#d5cf3a', 0.4, 0.85] } },
  mushroom: { '#b9a58f': { c: '#a5805c', r: 0.7, top: ['#8a6444', 0.5, 0.5], spot: ['#d9c2a4', 0.5, 12, 0.22] }, '#efe6d2': { r: 0.75, streak: ['#d0bf9c', 0.4, 20] } },
  pear: { '*': { c: '#d2b04e', r: 0.55, top: ['#b98f3a', 0.4, 0.75], spot: ['#8f6c28', 0.5, 26, 0.18] }, '#1e6b52': { c: '#6b4a2c', r: 0.8 } },
  pepper: { '#4fa04a': { c: '#3c9a3c', r: 0.18, top: ['#2a7a30', 0.4, 0.75], bot: ['#6ab84c', 0.4, 0.3] }, '#1e6b52': { c: '#4c8038', r: 0.6 } },
  watermelon: { '#4f9a4a': { c: '#58a548', r: 0.3, streak: ['#174a2a', 0.85, 17, 'x'], round: false }, '#1e6b52': { c: '#1d5a34', r: 0.3 } },
  asparagus: { stalk: { r: 0.5, bot: ['#d9dcae', 0.8, 0.28], spot: ['#4c7a3a', 0.4, 16, 0.15] }, tip: { c: '#4b7d4a', r: 0.6, top: ['#7a6a86', 0.4, 0.6] } },
  'bean-sprout': { shoot: { r: 0.3, bot: ['#d9c08a', 0.45, 0.2] }, seed: { c: '#ecc53c', r: 0.4 } },
  blueberry: { fruit: { c: '#3a4f9c', r: 0.5, top: ['#8093cf', 0.45, 0.4], spot: ['#a9b7de', 0.4, 9, 0.35] } },
  bread: { bread: { c: '#e3b374', r: 0.9, bot: ['#b87434', 0.5, 0.18], spot: ['#c98f4c', 0.4, 18, 0.25] }, crust: { c: '#b8682a', r: 0.6, top: ['#8f4a1a', 0.55, 0.45], spot: ['#d59a55', 0.35, 12, 0.25] } },
  burdock: { root: { r: 0.9, spot: ['#4f3820', 0.55, 16, 0.3] }, cut_end: { r: 0.7 } },
  butter: { butter: { c: '#f6d968', r: 0.34, top: ['#fbe9a0', 0.5, 0.7] } },
  cabbage: { outer_leaf: { c: '#5da04a', r: 0.55, top: ['#a5cf78', 0.6, 0.5], streak: ['#a9d07c', 0.3, 20] }, inner_leaf: { c: '#c4e098', r: 0.5, top: ['#e6f2c4', 0.6, 0.5] } },
  cheese: { cheese: { c: '#f5bd3a', r: 0.42, top: ['#fbd76c', 0.4, 0.6] }, cheese_side: { c: '#f2b530', r: 0.45 } },
  cherry: { fruit: { c: '#a8142e', r: 0.14, top: ['#d23a48', 0.4, 0.65] } },
  chive: { leaf: { c: '#4a9a3e', r: 0.5, bot: ['#cfe0a4', 0.7, 0.22], streak: ['#79bd5a', 0.35, 16] } },
  'cooked-rice': { rice: { r: 0.4, spot: ['#d8d0bd', 0.45, 17, 0.4] }, food_base: PLATE },
  crab: { shell: { c: '#dd4a2c', r: 0.32, top: ['#f08a55', 0.5, 0.6], spot: ['#f7b48a', 0.45, 13, 0.2] }, claw: { c: '#e2553a', r: 0.32 } },
  dumpling: { dough: { r: 0.45, bot: ['#d9a55e', 0.65, 0.25], spot: ['#e3cfa4', 0.4, 9, 0.3] }, crimp: { r: 0.5 } },
  eggplant: { body: { c: '#4a2468', r: 0.14, top: ['#8a5aa0', 0.45, 0.82] } },
  fishcake: { body: { c: '#e2b878', r: 0.55, spot: ['#b87a38', 0.6, 9, 0.35] }, edge: { r: 0.6 } },
  ginger: { body: { c: '#d7b070', r: 0.75, streak: ['#a77d42', 0.4, 6], spot: ['#a87e44', 0.45, 11, 0.25] }, cut_end: { c: '#f2dc8c', r: 0.5 } },
  grapefruit: { fruit: { c: '#ee7a4a', r: 0.42, top: ['#f4b050', 0.55, 0.6], spot: ['#cf5c34', 0.35, 26, 0.28] } },
  'ice-cream': { scoop: { r: 0.6, spot: ['#7a5434', 0.65, 20, 0.07], bot: ['#e9cfa0', 0.35, 0.35] }, food_base: PLATE },
  'lotus-root': { root: { r: 0.6, spot: ['#b99a7c', 0.4, 12, 0.25] }, cut_face: { r: 0.5 } },
  mango: { fruit: { c: '#f2a42c', r: 0.36, top: ['#d9512e', 0.7, 0.55], bot: ['#e6c24a', 0.5, 0.3] } },
  melon: { fruit: { c: '#efcf38', r: 0.34 }, fruit_stripe: { r: 0.4 } },
  peach: { fruit: { c: '#f6b79a', r: 0.85, top: ['#e5606a', 0.7, 0.45], bot: ['#f7dfa8', 0.6, 0.35] } },
  persimmon: { fruit: { c: '#ea7a1c', r: 0.24, top: ['#f2a03a', 0.45, 0.65], spot: ['#c9560f', 0.25, 12, 0.2] } },
  pineapple: { fruit: { c: '#e2a72a', r: 0.55, top: ['#a9a03a', 0.45, 0.6], spot: ['#a8661c', 0.55, 13, 0.3] }, fruit_rind: { c: '#9c6424', r: 0.7 } },
  pizza: { dough: { c: '#e2a552', r: 0.7, spot: ['#a85c22', 0.6, 11, 0.25], top: ['#f5cf6e', 0.6, 0.75] }, topping: { c: '#b8321f', r: 0.35 } },
  radish: { body: { r: 0.4, top: ['#b9d88c', 0.8, 0.72], streak: ['#d6d3bd', 0.35, 10] }, shoulder: { r: 0.45 } },
  'rice-cake': { '*': { r: 0.28 } },
  sausage: { meat: { c: '#cf5a48', r: 0.22, top: ['#e98a70', 0.45, 0.6], spot: ['#9c3426', 0.3, 12, 0.2] } },
  seaweed: { roll: { round: false, c: '#1f3a2c', r: 0.28, streak: ['#45705a', 0.45, 24], spot: ['#4c7a5e', 0.45, 22, 0.3] } },
  shellfish: { shell: { c: '#c9b79c', r: 0.45, streak: ['#7c6750', 0.6, 14] }, meat: { c: '#efc79c', r: 0.3 }, food_base: PLATE },
  shrimp: { meat: { ...MEAT, c: '#ee8460', streak: ['#fbd3bf', 0.6, 9] }, tail: { c: '#d9502f', r: 0.35 }, food_base: PLATE },
  squid: { meat: { c: '#e6cfd3', r: 0.24, top: ['#b98a98', 0.5, 0.5], spot: ['#9a6478', 0.5, 17, 0.2] }, food_base: PLATE },
  strawberry: { fruit: { c: '#d41f33', r: 0.24, top: ['#f0a08a', 0.5, 0.86] }, seed: { c: '#f3d06a', r: 0.5 } },
  tangerine: { fruit: { c: '#f28a16', r: 0.36, top: ['#f0a02a', 0.4, 0.6], spot: ['#d87410', 0.28, 34, 0.3] } },
  kiwi: { skin: { c: '#8a6a3c', r: 0.95, spot: ['#6a4e28', 0.4, 38, 0.4] } },
  'sweet-potato': { skin: { c: '#a3405a', r: 0.75, spot: ['#6e2438', 0.5, 11, 0.25], streak: ['#c46a7c', 0.3, 9, 'x'] } },
}

// ---------- 둥글리기 ----------

/** 같은 자리의 꼭짓점들이 같은 쪽을 보는지. 모서리를 일부러 세운 모형(상자 등)은 나누면 틈이 벌어지니 건드리지 않는다 */
function isSmooth(g: THREE.BufferGeometry): boolean {
  const p = g.attributes.position
  const n = g.attributes.normal
  const seen = new Map<string, number>()
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`
    const j = seen.get(key)
    if (j === undefined) seen.set(key, i)
    else if (n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j) < 0.995) return false
  }
  return true
}

/** 삼각형을 넷으로 나누고, 새 꼭짓점을 양 끝 법선이 만드는 곡면 위로 옮긴다(PN 삼각형의 변 가운데점) */
export function roundOff(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const P = g.attributes.position
  const N = g.attributes.normal
  const pos = Array.from(P.array as Float32Array)
  const nor = Array.from(N.array as Float32Array)
  const src = g.index ? Array.from(g.index.array) : Array.from({ length: P.count }, (_, i) => i)
  const mids = new Map<number, number>()
  const mid = (a: number, b: number) => {
    const key = Math.min(a, b) * P.count + Math.max(a, b)
    const hit = mids.get(key)
    if (hit !== undefined) return hit
    let wa = 0
    let wb = 0
    for (let k = 0; k < 3; k++) {
      const d = pos[b * 3 + k] - pos[a * 3 + k]
      wa += d * nor[a * 3 + k]
      wb -= d * nor[b * 3 + k]
    }
    const m = pos.length / 3
    const n = [0, 1, 2].map((k) => nor[a * 3 + k] + nor[b * 3 + k])
    const len = Math.hypot(...n) || 1
    for (let k = 0; k < 3; k++) {
      pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2 - (wa * nor[a * 3 + k] + wb * nor[b * 3 + k]) / 8)
      nor.push(n[k] / len)
    }
    mids.set(key, m)
    return m
  }
  const idx: number[] = []
  for (let i = 0; i < src.length; i += 3) {
    const [a, b, c] = [src[i], src[i + 1], src[i + 2]]
    const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)]
    idx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  out.setIndex(idx)
  return out
}

// ---------- 무늬 셰이더 ----------

const VERT_HEAD = 'varying vec3 vFood;\n'
const FRAG_HEAD = /* glsl */ `
varying vec3 vFood;
uniform vec3 fMin; uniform vec3 fSize; uniform float fUnit;
uniform vec4 fTop; uniform float fTopAt;
uniform vec4 fBot; uniform float fBotAt;
uniform vec4 fStreak; uniform float fStreakN; uniform float fStreakX;
uniform vec4 fSpot; uniform vec2 fSpotAt;
float fHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float fNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(fHash(i), fHash(i + vec3(1,0,0)), f.x), mix(fHash(i + vec3(0,1,0)), fHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fHash(i + vec3(0,0,1)), fHash(i + vec3(1,0,1)), f.x), mix(fHash(i + vec3(0,1,1)), fHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/* 화면에서 무늬가 점보다 잘아지면 지워서 자글거리지 않게 */
float fKeep(float cells) { return 1. - smoothstep(.35, .9, cells); }
`
const FRAG_BODY = /* glsl */ `
{
  vec3 q = (vFood - fMin) / fUnit;
  float t = clamp((vFood.y - fMin.y) / fSize.y, 0., 1.);
  float px = max(length(dFdx(q)), length(dFdy(q)));
  float soft = fNoise(q * 5.) - .5;
  vec3 c = diffuseColor.rgb * (1. + soft * .16);
  c = mix(c, fTop.rgb, fTop.a * smoothstep(fTopAt, 1., t + soft * .22));
  c = mix(c, fBot.rgb, fBot.a * (1. - smoothstep(0., fBotAt, t + soft * .16)));
  if (fStreak.a > 0.) {
    vec3 r = vFood - fMin - fSize * .5;
    vec2 d = normalize(mix(r.xz, r.yz, fStreakX) + 1e-5);
    float along = mix(t, r.x / fSize.x, fStreakX);
    float k = fNoise(vec3(d * fStreakN * .5, along * 1.6 + 7.));
    c = mix(c, fStreak.rgb, fStreak.a * smoothstep(.48, .78, k) * fKeep(px * fStreakN));
  }
  if (fSpot.a > 0.) {
    /* 결이 축을 따라 네모나게 보이지 않게, 비스듬히 돌린 두 겹을 섞는다 */
    vec3 w = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6) * q * fSpotAt.x;
    float k = fNoise(w + 3.) * .68 + fNoise(w.zxy * 1.9 + 9.) * .32;
    float edge = 1. - fSpotAt.y;
    c = mix(c, fSpot.rgb, fSpot.a * smoothstep(edge - .12, edge + .12, k) * fKeep(px * fSpotAt.x));
  }
  /* 바닥에 닿는 쪽은 살짝 그늘지게 */
  c *= mix(.8, 1., smoothstep(0., .3, (vFood.y - fMin.y) / fUnit * 2.));
  diffuseColor.rgb = c;
}
`

const v4 = (f?: readonly [string, number, ...unknown[]]) => {
  const c = new THREE.Color(f?.[0] ?? '#000000')
  return new THREE.Vector4(c.r, c.g, c.b, f?.[1] ?? 0)
}

function finishMaterial(src: THREE.MeshStandardMaterial, f: Finish, box: THREE.Box3, unit: number) {
  const mat = new THREE.MeshStandardMaterial({
    name: src.name,
    color: f.c ? new THREE.Color(f.c) : src.color,
    roughness: f.r ?? 0.5,
    metalness: 0,
    side: src.side,
    vertexColors: src.vertexColors,
  })
  const uniforms = {
    fMin: { value: box.min.clone() },
    fSize: { value: box.getSize(new THREE.Vector3()).max(new THREE.Vector3(1e-3, 1e-3, 1e-3)) },
    fUnit: { value: unit },
    fTop: { value: v4(f.top) },
    fTopAt: { value: f.top?.[2] ?? 0.99 },
    fBot: { value: v4(f.bot) },
    fBotAt: { value: f.bot?.[2] ?? 0.01 },
    fStreak: { value: v4(f.streak) },
    fStreakN: { value: f.streak?.[2] ?? 1 },
    fStreakX: { value: f.streak?.[3] === 'x' ? 1 : 0 },
    fSpot: { value: v4(f.spot) },
    fSpotAt: { value: new THREE.Vector2(f.spot?.[2] ?? 1, f.spot?.[3] ?? 0) },
  }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFood = position;')
    s.fragmentShader = FRAG_HEAD + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_BODY}`)
  }
  mat.customProgramCacheKey = () => 'food-finish'
  return mat
}

// ---------- 마감한 모형 ----------

const done = new Map<FoodModel, THREE.Group>()

/** 불러온(또는 만든) 모형을 마감해 돌려준다. 모형마다 한 번만 만들고, 식품끼리는 모양과 재질을 함께 쓴다 */
export function finishFood(name: FoodModel, scene: THREE.Object3D): THREE.Group {
  const hit = done.get(name)
  if (hit) return hit
  scene.updateMatrixWorld(true)
  // 같은 재질끼리 한 덩어리로 합쳐 그리는 횟수를 줄인다
  const parts = new Map<string, { mat: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[] }>()
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mat = m.material as THREE.MeshStandardMaterial
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k)
    const part = parts.get(mat.name) ?? { mat, geos: [] }
    part.geos.push(g)
    parts.set(mat.name, part)
  })
  const table = FINISH[name] ?? {}
  const size = new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3())
  const unit = Math.max(size.x, size.y, size.z)
  const out = new THREE.Group()
  for (const [key, { mat, geos }] of parts) {
    let g = geos.length > 1 ? mergeGeometries(geos) : geos[0]
    const base = key.replace(/\.\d+$/, '')
    const leafy = /^food_(green|basil)$|^#1e6b52$/.test(base)
    const finish = table[base] ?? (leafy ? GREEN : (table['*'] ?? {}))
    // 너무 작은 부속(꼭지·눈)과 이미 촘촘한 모형은 그대로
    if (finish.round !== false && !g.attributes.color && g.attributes.position.count >= 60 && isSmooth(g))
      for (let tris = (g.index?.count ?? g.attributes.position.count) / 3; tris < 450; tris *= 4) g = roundOff(g)
    g.computeBoundingBox()
    out.add(new THREE.Mesh(g, finishMaterial(mat, finish, g.boundingBox!, unit)))
  }
  done.set(name, out)
  return out
}
