import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Edges, OrbitControls, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { categoryOf } from '../lib/categories'
import { expiryLevel } from '../lib/expiry'
import {
  baseId,
  doorOf,
  isBin,
  isDoorCompartment,
  itemsBehindDoor,
  LEVEL_RING,
  pocketRectInDoor,
  shapeOfItem,
  sortByUrgency,
  lightToken,
  tintHex,
  token,
  type DoorSpec,
  type FridgeShape,
} from '../lib/fridgeShape'
import { BUNTING, type Celebration } from '../lib/celebrations'
import { magnetOf } from '../lib/notes'
import { drawArt, isArt, type MagnetKind } from '../lib/magnets'
import { bodyColor, foodColor, SHAPE_HEIGHT } from '../lib/container3d'
import { MODEL_HEIGHT, needsLabel, pickModel } from '../lib/model3d'
import { emojiOfItem, lookOfName } from '../lib/foodLook'
import { Container3D } from './Container3D'
import { useTheme } from '../lib/theme'
import type { Compartment, FridgePhoto, Item, Note } from '../lib/types'

export type CameraPreset = 'front' | 'left' | 'right' | 'top'

interface Props {
  fridgeId: string
  shape: FridgeShape
  compartments: Compartment[]
  itemsByCompartment: Map<string, Item[]>
  selectedId: string | null
  /** 문별 열림 상태. 없으면 열림 */
  doorOpen: Record<string, boolean>
  camera: CameraPreset
  /** 프리셋 버튼을 다시 눌러도 카메라가 돌아가도록 */
  cameraNonce: number
  onSelect: (compartmentId: string | null) => void
  onToggleDoor: (doorId: string) => void
  onOpenItem: (item: Item) => void
  /** 이스터에그: 안쪽 천장 조명을 연달아 누르면 */
  onEgg: () => void
  /** 이스터에그가 켜져 있는 동안 맨 위 칸에 반숙 달걀 */
  egg: boolean
  /** 첫 번째 문 앞면에 붙일 메모. 누르면 onOpenNotes */
  notes?: Note[]
  onOpenNotes?: () => void
  /** 두 번째 문(없으면 첫 번째 문) 앞면에 붙일 사진 */
  photos?: FridgePhoto[]
  /** 오늘이 생일·기념일이면 닫힌 문 위쪽에 가랜드와 축하 문구 */
  celebration?: Celebration | null
}

const WALL = 0.03
const PANEL = 0.05
const POCKET_DEPTH = 0.11
const OPEN_ANGLE = (105 * Math.PI) / 180
const NOTE_TILT = [-0.05, 0.035, -0.025]
/** 문 앞 메모 크기(m). 닫힌 문 정면에서 폰 글자가 11px 이상 되게 */
const NOTE_SIZE = 0.21
const NOTE_STEP = 0.215
/** 드래그(회전)와 탭을 구분하는 거리(px) */
const TAP_SLOP = 6

/**
 * 화면을 필요할 때만 그려서(frameloop="demand") 멈춰 있던 시간이 첫 dt 에 통째로 들어온다.
 * 그대로 쓰면 문·카메라가 한 장면 만에 끝까지 가 버리니 한 번에 흐르는 시간을 묶는다
 */
const MAX_DT = 1 / 24
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** 이번 장면에서 목표까지 남은 거리 중 얼마나 갈지(0~1). 움직임 줄이기면 바로 */
const ease = (dt: number, speed: number) => (reduceMotion() ? 1 : 1 - Math.exp(-speed * Math.min(dt, MAX_DT)))

/** 바닥 그림자를 드리우는 것(몸체·문)만 모은 층. 식품·누르는 자리는 빼서 그림자를 싸게 다시 굽는다 */
const SHADOW_LAYER = 1
const castsFloorShadow = (m: THREE.Object3D | null) => {
  m?.layers.enable(SHADOW_LAYER)
}

const isTap = (e: ThreeEvent<MouseEvent>) => e.delta <= TAP_SLOP

/** 빛을 받지 않는 종이·사진(meshBasicMaterial)의 밝기. 어두운 화면에서는 눈부시지 않게 조금 낮춘다 (index.css 메모 종이 -10% 와 맞춤) */
/** 어두운 화면에서 냉장고 빛·문 앞판 자체 밝기를 낮추는 비율 */
const sceneLight = () => (document.documentElement.dataset.theme === 'dark' ? 0.6 : 1)
const paperTint = () => (document.documentElement.dataset.theme === 'dark' ? '#e6e6e6' : '#ffffff')

// ---------- 이모지 텍스처 ----------

const textureCache = new Map<string, THREE.CanvasTexture>()

function cachedTexture(key: string, draw: (g: CanvasRenderingContext2D) => void, w = 128, h = 128) {
  const hit = textureCache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  textureCache.set(key, t)
  return t
}

const FONT = '"Pretendard Variable", Pretendard, system-ui, sans-serif'
const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/** 식품 앞면: 분류 tint 동그라미 + 이모지, 기한 단계면 테두리 */
function chipTexture(emoji: string, tint: string, ring?: string) {
  return cachedTexture(`chip|${emoji}|${tint}|${ring ?? ''}`, (g) => {
    g.fillStyle = tint
    g.beginPath()
    g.arc(64, 64, 58, 0, Math.PI * 2)
    g.fill()
    if (ring) {
      g.strokeStyle = ring
      g.lineWidth = 10
      g.stroke()
    }
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `72px ${EMOJI_FONT}`
    g.fillText(emoji, 64, 70)
  })
}

/** 작은 알약 배지: soft 바탕 + 진한 글자 */
function pillTexture(text: string, bg: string, fg: string) {
  return cachedTexture(
    `pill|${text}|${bg}|${fg}`,
    (g) => {
      g.fillStyle = bg
      g.beginPath()
      g.roundRect(4, 4, 248, 120, 60)
      g.fill()
      g.fillStyle = fg
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = `bold 64px ${FONT}`
      g.fillText(text, 128, 68)
    },
    256,
    128,
  )
}

/** 밝은 새틴 문 앞면: 위에서 아래로 아주 옅게 어두워진다 */
function satinTexture(base: string) {
  return cachedTexture(
    `satin|${base}`,
    (g) => {
      const c = new THREE.Color(base)
      const top = c.clone().lerp(new THREE.Color('#ffffff'), 0.35)
      const bottom = c.clone().multiplyScalar(0.96)
      const grad = g.createLinearGradient(0, 0, 0, 256)
      grad.addColorStop(0, `#${top.getHexString()}`)
      grad.addColorStop(1, `#${bottom.getHexString()}`)
      g.fillStyle = grad
      g.fillRect(0, 0, 8, 256)
    },
    8,
    256,
  )
}

/** 냉장고 문에 붙은 메모: 종이색 + 자석 + 앞 몇 줄 */
function noteTexture(note: Note, day?: MagnetKind) {
  return cachedTexture(
    `note|${note.id}|${note.color}|${note.body}|${day ?? ''}`,
    (g) => {
      // 불투명한 판에 붙이니 귀퉁이까지 꽉 채운다(둥글리면 빈 곳이 검은 점으로 보인다)
      g.fillStyle = lightToken(`note-${note.color}`)
      g.fillRect(0, 0, 256, 256)
      const magnet = magnetOf(note.body, day)
      g.textAlign = 'center'
      if (isArt(magnet)) {
        drawArt(g, magnet, 128, 28, 50, lightToken)
      } else if (magnet === 'heart') {
        g.fillStyle = lightToken('accent')
        g.font = `44px ${FONT}`
        g.fillText('♥', 128, 46)
      } else if (magnet === 'cake') {
        g.fillStyle = lightToken('accent')
        g.beginPath()
        g.roundRect(104, 22, 48, 28, 5)
        g.fill()
        g.fillRect(126, 6, 4, 16)
      } else if (magnet === 'egg') {
        g.fillStyle = '#ffffff'
        g.beginPath()
        g.ellipse(128, 26, 22, 18, 0, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = '#f6c343'
        g.beginPath()
        g.arc(128, 26, 9, 0, Math.PI * 2)
        g.fill()
      } else {
        g.fillStyle = lightToken('accent')
        g.beginPath()
        g.arc(128, 24, 13, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = lightToken('ink')
      g.font = `bold 44px ${FONT}`
      g.textAlign = 'left'
      // 어절(띄어쓰기) 단위로 줄바꿈(keep-all). 한 어절이 한 줄보다 길 때만 글자 단위로 자른다
      const MAX = 226
      const lines: string[] = []
      let line = ''
      for (const word of note.body.trim().split(/\s+/)) {
        const next = line ? `${line} ${word}` : word
        if (g.measureText(next).width <= MAX) {
          line = next
          continue
        }
        if (line) lines.push(line)
        line = ''
        for (const ch of word) {
          if (line && g.measureText(line + ch).width > MAX) {
            lines.push(line)
            line = ch
          } else line += ch
        }
      }
      lines.push(line)
      const shown = lines.slice(0, 4)
      if (lines.length > 4) shown[3] = shown[3].slice(0, -1) + '…'
      shown.forEach((l, i) => g.fillText(l, 15, 90 + i * 50))
    },
    256,
    256,
  )
}

/** 문에 붙인 사진 한 장: 흰 테두리(폴라로이드) + 사진. 사진은 4:5 로 가운데를 잘라 보인다 */
const PHOTO_TILT = [0.035, -0.03]
const PHOTO_W = 0.22

function usePhotoTexture(url: string, aspect: number) {
  const [tex, setTex] = useState<THREE.Texture | null>(null)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    let alive = true
    const loader = new THREE.TextureLoader()
    loader.setCrossOrigin('anonymous')
    loader.load(url, (t) => {
      if (!alive) return t.dispose()
      t.colorSpace = THREE.SRGBColorSpace
      // object-fit: cover 처럼 가운데를 4:5 로 자른다
      const img = t.image as { width: number; height: number }
      const ia = img.width / img.height
      if (ia > aspect) {
        t.repeat.set(aspect / ia, 1)
        t.offset.set((1 - aspect / ia) / 2, 0)
      } else {
        t.repeat.set(1, ia / aspect)
        t.offset.set(0, (1 - ia / aspect) / 2)
      }
      setTex(t)
      invalidate()
    })
    return () => {
      alive = false
    }
  }, [url, aspect, invalidate])
  useEffect(() => () => tex?.dispose(), [tex])
  return tex
}

function DoorPhoto({ photo, position, tilt, onOpen }: { photo: FridgePhoto; position: [number, number, number]; tilt: number; onOpen?: () => void }) {
  const pad = PHOTO_W * 0.06
  const iw = PHOTO_W - pad * 2
  const ih = iw * 1.25
  const fh = ih + pad + pad * 3.2
  const tex = usePhotoTexture(photo.url, iw / ih)
  return (
    <group
      position={position}
      rotation={[0, 0, tilt]}
      onClick={(e) => {
        if (!isTap(e)) return
        e.stopPropagation()
        onOpen?.()
      }}
    >
      <mesh>
        <planeGeometry args={[PHOTO_W, fh]} />
        <meshBasicMaterial color={paperTint()} toneMapped={false} />
      </mesh>
      <mesh position={[0, fh / 2 - pad - ih / 2, 0.0005]}>
        <planeGeometry args={[iw, ih]} />
        {tex ? <meshBasicMaterial key="photo" map={tex} color={paperTint()} toneMapped={false} /> : <meshBasicMaterial key="blank" color="#e5e7e6" />}
      </mesh>
      <mesh position={[0, fh / 2 - 0.004, 0.001]}>
        <circleGeometry args={[0.011, 20]} />
        <meshBasicMaterial color={lightToken('accent')} toneMapped={false} />
      </mesh>
    </group>
  )
}

/** 기념일 현수막: 위에는 깃발 가랜드, 아래에는 축하 문구 */
function bannerTexture(c: Celebration) {
  return cachedTexture(
    `banner|${c.id}|${c.title}`,
    (g) => {
      const w = 1040
      // 가랜드: 처진 줄에 깃발
      g.strokeStyle = lightToken('muted')
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(10, 8)
      g.quadraticCurveTo(w / 2, 58, w - 10, 8)
      g.stroke()
      if (c.snow) {
        g.fillStyle = lightToken('note-sky')
        for (const [x, y, r] of [[40, 70, 9], [150, 120, 6], [980, 60, 8], [900, 130, 6], [60, 200, 7], [1000, 210, 9]]) {
          g.beginPath()
          g.arc(x, y, r, 0, Math.PI * 2)
          g.fill()
        }
      }
      const n = 13
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        const x = 10 + (w - 20) * t
        const y = 8 + 100 * t * (1 - t)
        const fw = ((w - 20) / n) * 0.78
        const charm = c.charms?.[i % c.charms.length]
        if (charm) {
          // 명절: 깃발 대신 그날의 장식
          g.strokeStyle = lightToken('muted')
          g.lineWidth = 2
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x, y + 6)
          g.stroke()
          drawArt(g, charm, x, y + 6 + fw * 0.5, fw * 1.05, lightToken)
          continue
        }
        g.fillStyle = lightToken(BUNTING[i % BUNTING.length])
        g.strokeStyle = lightToken('line')
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(x - fw / 2, y)
        g.lineTo(x + fw / 2, y)
        g.lineTo(x, y + fw * 1.05)
        g.closePath()
        g.fill()
        g.stroke()
      }
      // 축하 문구 카드
      g.fillStyle = lightToken('surface')
      g.beginPath()
      g.roundRect(90, 92, w - 180, 160, 30)
      g.fill()
      g.textAlign = 'center'
      g.fillStyle = lightToken('accent')
      g.font = `800 62px ${FONT}`
      g.fillText(c.title, w / 2, 160)
      g.fillStyle = lightToken('muted')
      g.font = `600 44px ${FONT}`
      g.fillText(c.message, w / 2, 226)
    },
    1040,
    260,
  )
}

function CelebrationBanner({ shape, celebration }: { shape: FridgeShape; celebration: Celebration }) {
  const W = shape.width / 1000
  const H = shape.height / 1000
  const D = shape.depth / 1000
  const bw = W * 0.86
  const bh = (bw * 260) / 1040
  return (
    <mesh position={[0, H - 0.012 - bh / 2, D / 2 + 0.006]} renderOrder={2}>
      <planeGeometry args={[bw, bh]} />
      <meshBasicMaterial map={bannerTexture(celebration)} color={paperTint()} transparent toneMapped={false} depthWrite={false} />
    </mesh>
  )
}

// ---------- 식품 ----------

function ItemMesh({
  item,
  size,
  position,
  onOpen,
  space,
  maxH,
  labelTop = false,
}: {
  item: Item
  size: number
  /** 칸 안에서 쓸 수 있는 높이(m). 병처럼 키 큰 것만 이 높이에 맞춰 줄인다 */
  maxH: number
  position: [number, number, number]
  /** 이름표를 앞이 아니라 위에. 문 포켓은 문과 함께 돌아 '앞'이 보는 쪽이 아니라서 */
  labelTop?: boolean
  onOpen: (i: Item) => void
  space: 'fridge' | 'pantry'
}) {
  const [hover, setHover] = useState(false)
  const lv = expiryLevel(item.expiry_date)
  const ring = LEVEL_RING[lv]
  const cat = categoryOf(item.category)
  const look = lookOfName(item.name)
  const produce = look?.variant && look.variant !== 'label'
  const picked = shapeOfItem(item)
  // 이름으로 낱개 채소·과일을 알아봤고 용기를 따로 안 골랐으면 낱개로(상자 추정은 접는다)
  const kind = produce && !item.container && (picked === 'box' || picked === 'loose') ? 'loose' : picked
  const color = look?.color ? foodColor(look.color, space) : bodyColor(tintHex(cat.tint), kind, space)
  const model = pickModel(item.name, kind, !!item.container)
  const tall = model ? MODEL_HEIGHT[model.name] : SHAPE_HEIGHT[kind]
  const s = Math.min(size, maxH / tall) * (hover ? 1.08 : 1)
  const h = tall * s
  return (
    <group
      position={position}
      onClick={(e) => {
        if (!isTap(e)) return
        e.stopPropagation()
        onOpen(item)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHover(true)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        setHover(false)
        document.body.style.cursor = ''
      }}
    >
      <Container3D s={s} color={color} variant={look?.variant} band={look?.band} model={model} />
      {/* 누르는 자리: 모양과 상관없이 바닥 한 칸 크기 상자 */}
      <mesh position={[0, Math.max(h, s * 0.4) / 2, 0]} userData={{ item: true }}>
        <boxGeometry args={[s, Math.max(h, s * 0.4), s * 0.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {/* 기한 링: 지남·3일·7일만, 바닥에 얇게 */}
      {ring && (
        <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[s * 0.44, s * 0.52, 32]} />
          <meshBasicMaterial color={lightToken(ring)} side={THREE.DoubleSide} />
        </mesh>
      )}
      {/* 이름표: 모양만으로 무엇인지 알기 어려운 용기·기본 도형에만. 전용 모형이 있으면 가리지 않는다 */}
      {needsLabel(model) && (
        <sprite position={labelTop ? [0, h + s * 0.2, 0] : [0, Math.max(h * 0.45, s * 0.26), s * 0.42]} scale={[s * 0.36, s * 0.36, 1]}>
          <spriteMaterial map={chipTexture(emojiOfItem(item, cat.emoji), '#ffffff')} transparent depthWrite={false} toneMapped={false} />
        </sprite>
      )}
    </group>
  )
}

function MoreBadge({ count, size, position }: { count: number; size: number; position: [number, number, number] }) {
  return (
    <sprite position={[position[0], position[1] + size * 0.3, position[2]]} scale={[size * 1.2, size * 0.6, 1]}>
      <spriteMaterial map={pillTexture(`+${count}`, lightToken('sunken'), lightToken('muted'))} transparent depthWrite={false} />
    </sprite>
  )
}

/** 사각 바닥 영역(w × d)에 식품을 앞줄부터 채워 놓는다 */
function ItemGrid({
  items,
  width,
  depth,
  maxSize,
  baseSize = maxSize,
  maxH,
  floorY,
  onOpen,
  spread = false,
  labelTop,
}: {
  items: Item[]
  width: number
  depth: number
  maxSize: number
  /** 한 줄에 다 안 들어갈 때 줄어드는 한계. 이보다 많으면 뒷줄로 */
  baseSize?: number
  /** 칸 안에서 쓸 수 있는 높이(m) */
  maxH: number
  floorY: number
  labelTop?: boolean
  onOpen: (i: Item) => void
  /** 팬트리처럼 칸이 넓고 얕으면 크게, 칸 폭 전체에 고르게 */
  spread?: boolean
}) {
  if (!items.length) return null
  // 넓게 놓을 땐 크게 그리되, 팬트리는 모자라면 안 되니 칸 바닥에 전부 들어갈 때까지 줄인다
  let size = Math.max(0.035, Math.min(spread ? 0.15 : maxSize, maxSize, spread ? width / 1.2 / Math.min(items.length, 3) : Infinity))
  // 냉장고는 크게 시작해서, 앞줄 하나에 다 보일 때까지만 조금씩 줄인다
  while (!spread && size > baseSize && Math.floor(width / (size * 1.2)) < items.length) size = Math.max(baseSize, size * 0.95)
  while (spread && size > 0.035 && Math.floor(width / (size * 1.2)) * Math.max(1, Math.floor(depth / (size * 1.2))) < items.length) size *= 0.92
  const pitch = size * 1.2
  const cols = Math.max(1, Math.floor(width / pitch))
  const rows = Math.max(1, Math.floor(depth / pitch))
  const capacity = cols * rows
  const sorted = sortByUrgency(items)
  const shown = sorted.length > capacity ? sorted.slice(0, capacity - 1) : sorted
  const slot = (i: number): [number, number, number] => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const used = Math.min(cols, shown.length + (sorted.length > capacity ? 1 : 0))
    const x = spread ? (col + 0.5) * (width / used) - width / 2 : (col - (used - 1) / 2) * pitch
    return [x, floorY, depth / 2 - pitch / 2 - row * pitch]
  }
  return (
    <>
      {shown.map((it, i) => (
        <ItemMesh key={it.id} item={it} size={size} position={slot(i)} maxH={maxH} labelTop={labelTop} onOpen={onOpen} space={spread ? 'pantry' : 'fridge'} />
      ))}
      {sorted.length > capacity && <MoreBadge count={sorted.length - shown.length} size={size} position={slot(capacity - 1)} />}
    </>
  )
}

// ---------- 칸 ----------

const glass = { color: '#e2eeec', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0 }

function hitHandlers(id: string, onSelect: (id: string | null) => void) {
  return {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      if (!isTap(e)) return
      // 칸 안의 식품을 누른 경우엔 식품 쪽에서 처리
      if (e.intersections.some((h) => h.object.userData.item)) return
      e.stopPropagation()
      onSelect(baseId(id))
    },
  }
}

function CabinetCompartment({
  c,
  shape,
  items,
  selected,
  onSelect,
  onOpen,
}: {
  c: Compartment
  shape: FridgeShape
  items: Item[]
  selected: boolean
  onSelect: (id: string | null) => void
  onOpen: (i: Item) => void
}) {
  const W = shape.width / 1000
  const H = shape.height / 1000
  const D = shape.depth / 1000
  const l = c.layout!
  const iw = W - WALL * 2
  const ih = H - WALL * 2
  const x0 = -W / 2 + WALL + l.x * iw + 0.012
  const x1 = -W / 2 + WALL + (l.x + l.w) * iw - 0.012
  const yTop = H - WALL - l.y * ih
  const yBot = H - WALL - (l.y + l.h) * ih
  const z0 = -D / 2 + WALL + 0.01
  // 문 없는 선반장은 문 포켓 자리가 없으니 앞까지 쓴다
  const z1 = D / 2 - PANEL - (shape.doors.length ? POCKET_DEPTH : 0) - 0.015
  const w = x1 - x0
  const h = yTop - yBot
  const d = z1 - z0
  const bin = isBin(c)
  const binH = Math.min(h * 0.75, 0.3)

  return (
    <group position={[(x0 + x1) / 2, yBot, (z0 + z1) / 2]}>
      {shape.wood ? (
        bin ? (
          <Basket w={w} h={Math.min(h * 0.45, 0.12)} d={d} color={shape.wood.basket} selected={selected} />
        ) : (
          <mesh position={[0, 0.009, 0]}>
            <boxGeometry args={[w + 0.024, 0.018, d + 0.01]} />
            <meshStandardMaterial color={shape.wood.board} roughness={0.75} />
            {selected && <Edges color={lightToken('accent')} />}
          </mesh>
        )
      ) : bin ? (
        <Drawer w={w} h={binH} d={d} selected={selected} />
      ) : (
        <mesh position={[0, 0.004, 0]}>
          <boxGeometry args={[w + 0.02, 0.008, d]} />
          <meshStandardMaterial {...glass} />
          {selected && <Edges color={lightToken('accent')} />}
        </mesh>
      )}
      {/* 칸 선택용 투명 영역 */}
      <mesh position={[0, h / 2, 0]} {...hitHandlers(c.id, onSelect)}>
        <boxGeometry args={[w, h, d]} />
        <meshBasicMaterial color={lightToken('accent')} transparent opacity={selected ? 0.12 : 0} depthWrite={false} />
      </mesh>
      <ItemGrid
        items={items}
        width={w - 0.02}
        depth={d}
        maxSize={shape.wood ? h * 0.6 : Math.min(0.17, h * 0.85)}
        baseSize={Math.min(0.12, h * 0.6)}
        maxH={h * 0.86}
        floorY={shape.wood && !bin ? 0.018 : 0.008}
        onOpen={onOpen}
        spread={!!shape.wood}
      />
    </group>
  )
}

/** 냉장고 서랍: 뿌연 반투명 플라스틱 통. 앞판은 조금 더 진하고 윗변에 손잡이 턱이 있다 */
function Drawer({ w, h, d, selected }: { w: number; h: number; d: number; selected: boolean }) {
  const t = 0.006
  const wall = (opacity: number) => <meshStandardMaterial color="#eef3f3" transparent opacity={opacity} roughness={0.35} depthWrite={false} />
  const lip = selected ? lightToken('accent') : '#f7faf9'
  return (
    <group>
      <mesh position={[0, t / 2, 0]}>
        <boxGeometry args={[w, t, d]} />
        {wall(0.55)}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (w / 2 - t / 2), h / 2, 0]}>
          <boxGeometry args={[t, h, d]} />
          {wall(0.28)}
        </mesh>
      ))}
      <mesh position={[0, h / 2, d / 2 - t / 2]}>
        <boxGeometry args={[w, h, t]} />
        {wall(0.26)}
      </mesh>
      {/* 손잡이 턱: 앞판 윗변을 두껍게, 그 아래 얇은 그늘 */}
      <mesh position={[0, h - 0.008, d / 2 + 0.002]}>
        <boxGeometry args={[w, 0.016, 0.014]} />
        <meshStandardMaterial color={lip} roughness={0.45} />
      </mesh>
      <mesh position={[0, h - 0.02, d / 2 + 0.0005]}>
        <planeGeometry args={[w, 0.008]} />
        <meshBasicMaterial color="#5b6b66" transparent opacity={0.22} depthWrite={false} />
      </mesh>
    </group>
  )
}

/** 팬트리 바구니: 바닥과 네 벽만 있는 둥근 통. 앞 벽을 낮게 해 안의 식품이 보이게 */
function Basket({ w, h, d, color, selected }: { w: number; h: number; d: number; color: string; selected: boolean }) {
  const t = 0.012
  const front = h * 0.4
  const mat = <meshStandardMaterial color={color} roughness={0.85} />
  const edge = selected ? <Edges color={lightToken('accent')} /> : null
  return (
    <group>
      <RoundedBox args={[w, t, d]} radius={t / 2} position={[0, t / 2, 0]}>
        {mat}
      </RoundedBox>
      {[-1, 1].map((side) => (
        <RoundedBox key={side} args={[t, h, d]} radius={t / 2} position={[side * (w / 2 - t / 2), h / 2, 0]}>
          {mat}
          {edge}
        </RoundedBox>
      ))}
      <RoundedBox args={[w, h, t]} radius={t / 2} position={[0, h / 2, -d / 2 + t / 2]}>
        {mat}
      </RoundedBox>
      <RoundedBox args={[w, front, t]} radius={t / 2} position={[0, front / 2, d / 2 - t / 2]}>
        {mat}
        {edge}
      </RoundedBox>
    </group>
  )
}

// ---------- 재질감: 스튜디오 반사 ----------

/**
 * 폰(손가락 화면 + 짧은 변 600px 미만)은 반사맵을 끄고 바닥 그림자 해상도를 절반으로.
 * 측정(폰 390 에뮬레이션, 문 연 채 돌리기): 반사맵이 프레임 시간을 약 +23%(24→29.5ms) 올리고,
 * 그림자 두 겹·가장자리 하이라이트는 차이 없음(±1ms). 정지 화면은 frameloop="demand" 라 비용이 없다.
 */
const LITE =
  typeof matchMedia !== 'undefined' &&
  matchMedia('(pointer: coarse)').matches &&
  Math.min(screen.width, screen.height) < 600

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>()

/**
 * 약한 스튜디오 반사맵. 바깥 껍데기(문·몸체·손잡이)에만 envMap 으로 붙이고
 * scene.environment 는 건드리지 않아 안쪽·식품 색은 그대로 둔다. 네트워크 없이 한 번만 굽는다.
 */
function useStudioEnv(): THREE.Texture | null {
  const gl = useThree((s) => s.gl)
  return useMemo(() => {
    if (LITE) return null
    let t = envCache.get(gl)
    if (!t) {
      const pmrem = new THREE.PMREMGenerator(gl)
      const room = new RoomEnvironment()
      t = pmrem.fromScene(room, 0.04, 0.1, 100, { size: 128 }).texture
      room.dispose()
      pmrem.dispose()
      envCache.set(gl, t)
    }
    return t
  }, [gl])
}

/** 바깥 재질의 반사 세기. 색이 바뀌어 보이지 않을 만큼만 */
const ENV = { satin: 0.12, metal: 0.07, body: 0.2, groove: 0.3 }

/** 문 가장자리 하이라이트 두께(m). 윗변·여는 쪽 옆변은 밝게, 아랫변은 살짝 어둡게 */
const EDGE = 0.0035

function DoorEdges({ dw, dh, sign, metal }: { dw: number; dh: number; sign: number; metal: boolean }) {
  // 빛이 위 앞쪽에서 오니 윗변이 가장 밝고, 여는 쪽 옆변은 그 절반
  const hi = metal ? 0.32 : 0.75
  const z = PANEL + 0.0009
  const w = dw - 0.006
  const h = dh - 0.006
  return (
    <group>
      <mesh position={[0, h / 2 - EDGE / 2, z]}>
        <planeGeometry args={[w, EDGE]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={hi} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[sign * (w / 2 - EDGE / 2), 0, z]}>
        <planeGeometry args={[EDGE, h - EDGE * 2]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={hi * 0.5} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, -h / 2 + EDGE / 2, z]}>
        <planeGeometry args={[w, EDGE]} />
        <meshBasicMaterial color="#000000" transparent opacity={metal ? 0.18 : 0.07} depthWrite={false} />
      </mesh>
    </group>
  )
}

// ---------- 문 ----------

const GROOVE = '#2b2c2c'
/** 무광 문 앞면 기본색 (디자인 가이드: 밝은 새틴) */
const SATIN = '#e9ecea'

/** 손잡이: 비스포크는 위아래 문 사이 가로 홈, 쿠쿠는 경첩 반대쪽 옆면의 세로 홈 */
function Handle({ shape, door, dw, dh, sign }: { shape: FridgeShape; door: DoorSpec; dw: number; dh: number; sign: number }) {
  const env = useStudioEnv()
  if (shape.handle === 'groove-h') {
    // 다른 문과 맞닿는 가로 모서리 쪽에 홈
    const atBottom = door.rect.y + door.rect.h < 0.999
    const y = atBottom ? -dh / 2 + 0.012 : dh / 2 - 0.012
    return (
      <>
        <mesh position={[0, y, PANEL + 0.002]}>
          <boxGeometry args={[dw - 0.004, 0.024, 0.004]} />
          <meshStandardMaterial color={GROOVE} roughness={0.7} envMap={env} envMapIntensity={ENV.groove} />
        </mesh>
        {/* 문 안쪽 가장자리의 얇은 세로 손잡이 (2D와 같은 자리) */}
        <mesh position={[sign * (dw / 2 - 0.006), atBottom ? -dh * 0.18 : dh * 0.18, PANEL + 0.002]}>
          <boxGeometry args={[0.006, Math.min(dh * 0.3, 0.3), 0.004]} />
          <meshStandardMaterial color={GROOVE} roughness={0.7} envMap={env} envMapIntensity={ENV.groove} />
        </mesh>
      </>
    )
  }
  return (
    <mesh position={[sign * (dw / 2 - 0.006), dh * 0.1, PANEL + 0.002]}>
      <boxGeometry args={[0.012, Math.min(dh * 0.3, 0.35), 0.004]} />
      <meshStandardMaterial color={GROOVE} roughness={0.7} envMap={env} envMapIntensity={ENV.groove} />
    </mesh>
  )
}

/** 문 앞 표시창(쿠쿠 상단 디스플레이). 정면 비율 좌표를 이 문의 로컬 좌표로 옮긴다 */
function DoorDisplay({ shape, door, dw, dh }: { shape: FridgeShape; door: DoorSpec; dw: number; dh: number }) {
  const d = shape.display!
  const cx = d.x + d.w / 2
  const cy = d.y + d.h / 2
  if (cx < door.rect.x || cx > door.rect.x + door.rect.w || cy < door.rect.y || cy > door.rect.y + door.rect.h) return null
  const lx = ((cx - door.rect.x) / door.rect.w - 0.5) * dw
  const ly = (0.5 - (cy - door.rect.y) / door.rect.h) * dh
  const w = (d.w / door.rect.w) * dw
  const h = (d.h / door.rect.h) * dh
  return (
    <group position={[lx, ly, PANEL + 0.002]}>
      <mesh>
        <boxGeometry args={[w, h, 0.003]} />
        <meshStandardMaterial color="#111214" roughness={0.3} />
      </mesh>
      {[0.28, 0.05, -0.18].map((t) => (
        <mesh key={t} position={[0, h * t, 0.002]}>
          <planeGeometry args={[w * 0.55, h * 0.08]} />
          <meshBasicMaterial color="#9aa3ad" transparent opacity={0.7} />
        </mesh>
      ))}
    </group>
  )
}

function Door({
  door,
  shape,
  open,
  pockets,
  itemsByCompartment,
  hiddenWarnings,
  selectedId,
  onToggle,
  onSelect,
  onOpen,
  notes = [],
  photos = [],
  drop = 0,
  bannerH = 0,
  dayMagnet,
  bounce = 0,
  onOpenNotes,
  moving,
}: {
  door: DoorSpec
  shape: FridgeShape
  open: boolean
  /** 문 앞면에 붙일 메모 */
  notes?: Note[]
  photos?: FridgePhoto[]
  /** 기념일 현수막이 걸리면 메모·사진을 그만큼 아래로 (m) */
  drop?: number
  /** 기념일 현수막 높이 (m). 문 위 '지남' 표시가 현수막 밑으로 내려온다 */
  bannerH?: number
  /** 명절·국경일 자석 */
  dayMagnet?: MagnetKind
  /** 바뀔 때마다 메모·사진이 한 번 통통 튄다 (냉장고 한 바퀴 이스터에그) */
  bounce?: number
  onOpenNotes?: () => void
  /** 지금 움직이는 문들. 바닥 그림자가 이걸 보고 따라 움직인다 */
  moving: Set<string>
  pockets: Compartment[]
  itemsByCompartment: Map<string, Item[]>
  /** 문이 닫혀 있을 때 앞에 띄울 경고: 가장 급한 단계와 그 개수 */
  hiddenWarnings: { level: 'expired' | 'urgent'; count: number } | null
  selectedId: string | null
  onToggle: () => void
  onSelect: (id: string | null) => void
  onOpen: (i: Item) => void
}) {
  const ref = useRef<THREE.Group>(null)
  const env = useStudioEnv()
  const W = shape.width / 1000
  const H = shape.height / 1000
  const D = shape.depth / 1000
  const gap = 0.004
  const dw = door.rect.w * W - gap
  const dh = door.rect.h * H - gap
  const left = door.hinge === 'left'
  const sign = left ? 1 : -1
  const hingeX = -W / 2 + (left ? door.rect.x : door.rect.x + door.rect.w) * W + (left ? gap / 2 : -gap / 2)
  const cy = H - (door.rect.y + door.rect.h / 2) * H
  const target = open ? (left ? -OPEN_ANGLE : OPEN_ANGLE) : 0

  const magnets = useRef<THREE.Group>(null)
  const hop = useRef(-1)
  useEffect(() => {
    if (bounce && !reduceMotion()) hop.current = 0
  }, [bounce])
  useFrame((state, dt) => {
    const m = magnets.current
    if (m && hop.current >= 0) {
      // 400ms 동안 두 번 통통
      hop.current += Math.min(dt, MAX_DT)
      const t = Math.min(1, hop.current / 0.4)
      m.position.y = Math.abs(Math.sin(t * Math.PI * 2)) * 0.03 * (1 - t)
      if (t >= 1) {
        m.position.y = 0
        hop.current = -1
      }
      state.invalidate()
    }
    const g = ref.current
    if (!g) return
    const diff = target - g.rotation.y
    if (Math.abs(diff) < 0.001) {
      g.rotation.y = target
      moving.delete(door.id)
      return
    }
    moving.add(door.id)
    g.rotation.y += diff * ease(dt, 8)
    state.invalidate()
  })

  // 문이 움직이다 사라져도(냉장고를 바꿀 때) 그림자가 계속 다시 구워지지 않게
  useEffect(() => () => void moving.delete(door.id), [moving, door.id])

  return (
    <group ref={ref} position={[hingeX, cy, D / 2 - PANEL]}>
      <group position={[(sign * dw) / 2, 0, 0]}>
        <mesh
          ref={castsFloorShadow}
          position={[0, 0, PANEL / 2]}
          onClick={(e) => {
            if (!isTap(e)) return
            e.stopPropagation()
            onToggle()
          }}
        >
          <boxGeometry args={[dw, dh, PANEL]} />
          <meshStandardMaterial color={shape.door.frame} metalness={0.3} roughness={0.5} envMap={env} envMapIntensity={ENV.body} />
        </mesh>
        {/* 문 앞판: 테두리를 살짝 남기고 덮는다 */}
        <mesh position={[0, 0, PANEL + 0.0006]}>
          <planeGeometry args={[dw - 0.006, dh - 0.006]} />
          {shape.door.metal ? (
            <meshStandardMaterial color={shape.door.color} metalness={0.55} roughness={0.38} envMap={env} envMapIntensity={ENV.metal} />
          ) : (
            // 조명에 회색으로 죽지 않게 자체 밝기를 조금 더한 새틴
            <meshStandardMaterial
              map={satinTexture(SATIN)}
              emissiveMap={satinTexture(SATIN)}
              emissive="#ffffff"
              emissiveIntensity={0.3 * sceneLight()}
              metalness={0.05}
              roughness={0.45}
              envMap={env}
              envMapIntensity={ENV.satin}
            />
          )}
        </mesh>
        {!shape.wood && <DoorEdges dw={dw} dh={dh} sign={sign} metal={shape.door.metal} />}
        <Handle shape={shape} door={door} dw={dw} dh={dh} sign={sign} />
        {shape.display && <DoorDisplay shape={shape} door={door} dw={dw} dh={dh} />}
        {/* 문 가장자리 패킹: 닫았을 때 문 사이로 안이 비치지 않게 */}
        <mesh position={[sign * (dw / 2 - 0.004), 0, -0.012]}>
          <boxGeometry args={[0.016, dh - 0.01, 0.024]} />
          <meshStandardMaterial color="#a5aaa8" />
        </mesh>
        {/* 문 안쪽 면 */}
        <mesh position={[0, 0, -0.001]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[dw - 0.02, dh - 0.02]} />
          <meshStandardMaterial color="#fafaf8" />
        </mesh>
        {!open && hiddenWarnings && (
          <sprite position={[0, bannerH ? Math.min(dh / 2 - 0.12, H - 0.012 - bannerH - 0.05 - cy) : dh / 2 - 0.12, PANEL + 0.03]} scale={[0.16, 0.08, 1]}>
            <spriteMaterial
              map={pillTexture(
                `${hiddenWarnings.level === 'expired' ? '지남' : '3일'} ${hiddenWarnings.count}`,
                lightToken(`${hiddenWarnings.level}-soft`),
                lightToken(hiddenWarnings.level),
              )}
              transparent
              toneMapped={false}
            />
          </sprite>
        )}
        <group ref={magnets}>
        {notes.map((n, i) => (
          <mesh
            key={n.id}
            // 문 가운데에 지그재그로 (손잡이와 겹치지 않게 가운데 쪽)
            position={[(i % 2 ? 1 : -1) * Math.min(0.05, dw * 0.1), dh * 0.2 - drop - i * NOTE_STEP, PANEL + 0.002 + i * 0.0004]}
            rotation={[0, 0, NOTE_TILT[i % NOTE_TILT.length]]}
            onClick={(e) => {
              if (!isTap(e)) return
              e.stopPropagation()
              onOpenNotes?.()
            }}
          >
            <planeGeometry args={[NOTE_SIZE, NOTE_SIZE]} />
            <meshBasicMaterial map={noteTexture(n, dayMagnet)} color={paperTint()} toneMapped={false} />
          </mesh>
        ))}
        {photos.map((p, i) => (
          <DoorPhoto
            key={p.id}
            photo={p}
            // 문 위쪽 가운데, 두 번째 장은 아래로 살짝 겹쳐서
            position={[(i % 2 ? -1 : 1) * Math.min(0.04, dw * 0.08), dh * 0.16 - drop * 1.6 - i * 0.24, PANEL + 0.003 + i * 0.0004]}
            tilt={PHOTO_TILT[i % PHOTO_TILT.length]}
            onOpen={onOpenNotes}
          />
        ))}
        </group>
        {pockets.map((p) => (
          <Pocket
            key={p.id}
            c={p}
            door={door}
            dw={dw}
            dh={dh}
            items={itemsByCompartment.get(p.id) ?? []}
            selected={selectedId === baseId(p.id)}
            onSelect={onSelect}
            onOpen={onOpen}
          />
        ))}
      </group>
    </group>
  )
}

function Pocket({
  c,
  door,
  dw,
  dh,
  items,
  selected,
  onSelect,
  onOpen,
}: {
  c: Compartment
  door: DoorSpec
  dw: number
  dh: number
  items: Item[]
  selected: boolean
  onSelect: (id: string | null) => void
  onOpen: (i: Item) => void
}) {
  const r = pocketRectInDoor(door, c)
  const w = r.w * dw
  const h = r.h * dh
  // 세로로 긴 포켓(냉동고 문)은 선반 여러 단으로 나눈다
  const tiers = Math.max(1, Math.round(h / 0.22))
  const tierH = h / tiers
  const sorted = sortByUrgency(items)
  const per = Math.ceil(sorted.length / tiers)
  const top = dh / 2 - r.y * dh
  const lipH = Math.min(0.07, tierH * 0.45)
  return (
    <group position={[(r.x + r.w / 2 - 0.5) * dw, top - h, -POCKET_DEPTH / 2]}>
      {Array.from({ length: tiers }, (_, t) => {
        const y = t * tierH
        const tierItems = sorted.slice((tiers - 1 - t) * per, (tiers - t) * per)
        return (
          <group key={t} position={[0, y, 0]}>
            <mesh position={[0, 0.004, 0]}>
              <boxGeometry args={[w, 0.008, POCKET_DEPTH]} />
              <meshStandardMaterial color="#e6ebea" transparent opacity={0.85} />
            </mesh>
            <mesh position={[0, lipH / 2, -POCKET_DEPTH / 2]}>
              <boxGeometry args={[w, lipH, 0.006]} />
              <meshStandardMaterial {...glass} opacity={0.45} />
              {selected && <Edges color={lightToken('accent')} />}
            </mesh>
            <ItemGrid
              items={tierItems}
              width={w - 0.01}
              depth={POCKET_DEPTH}
              maxSize={Math.min(tierH * 0.7, POCKET_DEPTH * 0.95)}
              baseSize={Math.min(tierH * 0.6, POCKET_DEPTH * 0.8)}
              maxH={tierH * 0.86}
              floorY={0.008}
              labelTop
              onOpen={onOpen}
            />
          </group>
        )
      })}
      <mesh position={[0, h / 2, 0]} {...hitHandlers(c.id, onSelect)}>
        <boxGeometry args={[w, h, POCKET_DEPTH]} />
        <meshBasicMaterial color={lightToken('accent')} transparent opacity={selected ? 0.15 : 0} depthWrite={false} />
      </mesh>
    </group>
  )
}

// ---------- 몸체 ----------

function Cabinet({ shape }: { shape: FridgeShape }) {
  const W = shape.width / 1000
  const H = shape.height / 1000
  const D = shape.depth / 1000
  const bodyD = D - PANEL
  const zc = -PANEL / 2
  const env = useStudioEnv()
  const mat = shape.wood ? (
    <meshStandardMaterial color={shape.body} roughness={0.75} />
  ) : (
    <meshStandardMaterial color={shape.body} metalness={0.3} roughness={0.5} envMap={env} envMapIntensity={ENV.body} />
  )
  // 팬트리 안쪽은 그늘져도 밝게 보이도록 같은 색으로 살짝 빛나게 해서 식품이 앞으로 떠 보이게
  const inner = shape.wood ? (
    <meshStandardMaterial color={shape.wood.inner} emissive={shape.wood.inner} emissiveIntensity={0.35} roughness={0.9} />
  ) : (
    <meshStandardMaterial color="#fafaf8" roughness={0.8} />
  )
  const iw = W - WALL * 2
  const ih = H - WALL * 2
  return (
    <group>
      {/* 바깥: 옆판은 위아래 판 사이에 끼워 면이 겹쳐 깜빡이지 않게. 뒤판도 바깥은 몸체 색 */}
      {[-1, 1].map((side) => (
        <mesh key={side} ref={castsFloorShadow} position={[side * (W / 2 - WALL / 2), H / 2, zc]}>
          <boxGeometry args={[WALL, H - WALL * 2, bodyD]} />
          {mat}
        </mesh>
      ))}
      {[H - WALL / 2, WALL / 2].map((y) => (
        <mesh key={y} ref={castsFloorShadow} position={[0, y, zc]}>
          <boxGeometry args={[W, WALL, bodyD]} />
          {mat}
        </mesh>
      ))}
      <mesh position={[0, H / 2, -D / 2 + WALL / 2]}>
        <boxGeometry args={[iw, ih, WALL]} />
        {mat}
      </mesh>
      <mesh position={[0, H / 2, -D / 2 + WALL + 0.0005]}>
        <planeGeometry args={[iw, ih]} />
        {inner}
      </mesh>
      {/* 안쪽 흰 내벽: 바깥 몸체 색과 상관없이 안은 밝게 */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (W / 2 - WALL - 0.0005), H / 2, zc]} rotation={[0, (-side * Math.PI) / 2, 0]}>
          <planeGeometry args={[bodyD, H - WALL * 2]} />
          {inner}
        </mesh>
      ))}
      {[WALL + 0.0005, H - WALL - 0.0005].map((y, i) => (
        <mesh key={y} position={[0, y, zc]} rotation={[i === 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0]}>
          <planeGeometry args={[W - WALL * 2, bodyD]} />
          {inner}
        </mesh>
      ))}
      {/* 칸막이 */}
      {shape.dividers.map((dv, i) =>
        dv.dir === 'h' ? (
          <mesh key={i} position={[-W / 2 + WALL + ((dv.from + dv.to) / 2) * iw, H - WALL - dv.at * ih, zc]}>
            <boxGeometry args={[(dv.to - dv.from) * iw, 0.05, bodyD]} />
            {inner}
          </mesh>
        ) : (
          <mesh key={i} position={[-W / 2 + WALL + dv.at * iw, H - WALL - ((dv.from + dv.to) / 2) * ih, zc]}>
            <boxGeometry args={[0.04, (dv.to - dv.from) * ih, bodyD]} />
            {inner}
          </mesh>
        ),
      )}
    </group>
  )
}

// ---------- 이스터에그 ----------

/** 반숙 달걀(써니사이드업) 그림. ui.tsx 의 SunnyEgg 와 같은 모양 */
function eggTexture() {
  return cachedTexture('egg', (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.ellipse(64, 66, 56, 48, -0.2, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = lightToken('line')
    g.lineWidth = 3
    g.stroke()
    g.fillStyle = '#f6c343'
    g.beginPath()
    g.arc(62, 64, 22, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,.7)'
    g.beginPath()
    g.arc(55, 57, 6, 0, Math.PI * 2)
    g.fill()
  })
}

/** 안쪽 천장 조명: 2초 안에 다섯 번 누르면 onEgg */
function CeilingLight({ shape, onEgg }: { shape: FridgeShape; onEgg: () => void }) {
  const taps = useRef<number[]>([])
  const W = shape.width / 1000
  const H = shape.height / 1000
  const D = shape.depth / 1000
  return (
    <mesh
      position={[0, H - WALL - 0.004, -PANEL / 2 - 0.05]}
      rotation={[Math.PI / 2, 0, 0]}
      onClick={(e) => {
        if (!isTap(e)) return
        e.stopPropagation()
        const now = performance.now()
        taps.current = [...taps.current.filter((t) => now - t < 2000), now]
        if (taps.current.length >= 5) {
          taps.current = []
          onEgg()
        }
      }}
    >
      <planeGeometry args={[W * 0.4, D * 0.3]} />
      {/* 팬트리엔 조명이 없으니 안 보이게만 두고 누르는 자리는 그대로 */}
      <meshBasicMaterial color="#ffffff" transparent={!!shape.wood} opacity={shape.wood ? 0 : 1} />
    </mesh>
  )
}

// ---------- 카메라 ----------

/** 칸을 고르면 카메라가 다가갈 상자(월드 좌표, m) */
interface Focus {
  x: number
  y: number
  w: number
  h: number
}

/** 비스듬한 각도에서 냉장고와 활짝 연 문이 모두 들어오는 가장 가까운 자리. 화면 가운데도 함께 맞춘다 */
function fitView(shape: FridgeShape, dir: THREE.Vector3, fovY: number, aspect: number) {
  const W = shape.width / 1000
  const H = shape.height / 1000
  const D = shape.depth / 1000
  const pts: THREE.Vector3[] = []
  for (const x of [-W / 2, W / 2]) for (const y of [0, H]) for (const z of [-D / 2, D / 2]) pts.push(new THREE.Vector3(x, y, z))
  for (const d of shape.doors) {
    const left = d.hinge === 'left'
    const hx = -W / 2 + (left ? d.rect.x : d.rect.x + d.rect.w) * W
    const out = (left ? 1 : -1) * d.rect.w * W
    for (const y of [H - d.rect.y * H, H - (d.rect.y + d.rect.h) * H])
      pts.push(new THREE.Vector3(hx + out * Math.cos(OPEN_ANGLE), y, D / 2 - PANEL + Math.abs(out) * Math.sin(OPEN_ANGLE)))
  }
  const back = dir.clone().normalize()
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize()
  const up = back.clone().cross(right)
  const ty = Math.tan(fovY / 2) * 0.94
  const tx = ty * aspect
  const p = pts.map((v) => [v.dot(right), v.dot(up), v.dot(back)])
  // 한 축에서 양쪽 끝이 화면에 닿는 거리와 그때의 가운데
  const axis = (k: 0 | 1, t: number) => {
    const hi = Math.max(...p.map((q) => q[k] + q[2] * t))
    const lo = Math.min(...p.map((q) => q[k] - q[2] * t))
    return { dist: (hi - lo) / 2 / t, mid: (hi + lo) / 2 }
  }
  const ax = axis(0, tx)
  const ay = axis(1, ty)
  const target = right.clone().multiplyScalar(ax.mid).addScaledVector(up, ay.mid)
  return { target, position: target.clone().addScaledVector(back, Math.max(ax.dist, ay.dist)) }
}

function CameraRig({
  fridgeId,
  shape,
  preset,
  nonce,
  closed,
  focus,
  onSpin,
}: {
  fridgeId: string
  shape: FridgeShape
  preset: CameraPreset
  nonce: number
  closed: boolean
  focus: Focus | null
  onSpin?: () => void
}) {
  // 매 렌더마다 새 객체가 와도 같은 칸이면 다시 움직이지 않게 숫자로 비교한다
  const fx0 = focus?.x
  const fy0 = focus?.y
  const fw0 = focus?.w
  const fh0 = focus?.h
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera, invalidate, size } = useThree()
  const H = shape.height / 1000
  const W = shape.width / 1000
  const goal = useRef<THREE.Vector3 | null>(null)
  const goalTarget = useRef<THREE.Vector3 | null>(null)
  // 문이 한쪽으로만 열리면(쿠쿠) 열린 문까지 화면 가운데 오도록 그쪽으로 조금 옮긴다
  const hinges = new Set(shape.doors.map((d) => d.hinge))
  const shiftX = hinges.size === 1 ? (hinges.has('right') ? 0.4 : -0.4) * W : 0
  const closeUp = closed && preset === 'front'
  const center = useMemo(() => new THREE.Vector3(closeUp ? 0 : shiftX, H / 2, 0), [H, shiftX, closeUp])

  // 손으로 돌린 시점은 손을 뗀 자리에 둔다. 새로 고침·문 여닫기·화면 크기 변화로는 되돌리지 않고,
  // 각도 버튼·냉장고 바꾸기·칸 고르기처럼 직접 시킨 때만 옮긴다
  const held = useRef(false)
  const byHand = useRef(false)
  const asked = useRef({ view: '', focus: '' })
  // 칸으로 다가가기 직전에 손으로 맞춰 둔 시점. 칸에서 나오면 여기로 돌아온다
  const before = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null)
  const view = `${fridgeId}|${preset}|${nonce}`
  const focusKey = fx0 === undefined ? '' : `${fx0}|${fy0}|${fw0}|${fh0}`

  useEffect(() => {
    const was = asked.current
    asked.current = { view, focus: focusKey }
    if (was.view !== view) before.current = null
    else if (was.focus === focusKey) {
      if (byHand.current) return
    } else if (!was.focus) {
      const c = controls.current
      before.current = byHand.current && c ? { position: camera.position.clone(), target: c.target.clone() } : null
    } else if (!focusKey && before.current) {
      goal.current = before.current.position
      goalTarget.current = before.current.target
      before.current = null
      byHand.current = true
      invalidate()
      return
    }
    byHand.current = false
    const cam = camera as THREE.PerspectiveCamera
    const aspect = size.width / size.height
    const fov = (cam.fov * Math.PI) / 180
    if (fx0 !== undefined && fy0 !== undefined && fw0 !== undefined && fh0 !== undefined) {
      // 고른 칸이 화면 폭을 거의 채우도록(높이는 60%까지), 살짝 위에서 내려다보는 정면으로
      const fx = fw0 / 0.92 / 2 / Math.tan(fov / 2) / aspect
      const fy = fh0 / 0.6 / 2 / Math.tan(fov / 2)
      const target = new THREE.Vector3(fx0, fy0, 0)
      goal.current = new THREE.Vector3(0, 0.25, 1).normalize().multiplyScalar(Math.max(fx, fy) + shape.depth / 2000).add(target)
      goalTarget.current = target
      invalidate()
      return
    }
    if (preset !== 'front') {
      const dir = { left: [-0.8, 0.2, 0.75], right: [0.8, 0.2, 0.75], top: [0, 1.4, 0.7] }[preset]
      const v = fitView(shape, new THREE.Vector3(...dir), fov, aspect)
      goal.current = v.position
      goalTarget.current = v.target
      invalidate()
      return
    }
    const open = shape.doors.length === 0
    const fitH = (H * (open ? 1.02 : 1.0)) / 2 / Math.tan(fov / 2)
    // 문 없는 선반장은 문 몫의 여유가 필요 없어 카드 폭 80~85%까지 당긴다
    // 문 연 냉장고 정면은 열린 문 끝이 살짝 걸칠 만큼만 여유를 둬서 식품이 크게 보이게
    const spanW = open ? 1.2 : 1.3
    const fitW = (W * spanW) / 2 / Math.tan(fov / 2) / aspect
    const fitClosed = W / 0.85 / 2 / Math.tan(fov / 2) / aspect
    // 닫힌 정면은 냉장고 전체가 위아래 여유를 두고 들어오게
    const dist = closeUp ? Math.max(fitClosed, fitH * 1.08) + shape.depth / 2000 : Math.max(fitH, fitW) + shape.depth / 1000
    const target = center.clone()
    goal.current = new THREE.Vector3(0, 0.12, 1).normalize().multiplyScalar(dist).add(target)
    goalTarget.current = target
    // 처음 열 때는 날아오지 않고 바로 제자리에서
    if (!was.view) {
      camera.position.copy(goal.current)
      controls.current?.target.copy(target)
      controls.current?.update()
    }
    invalidate()
  }, [view, focusKey, preset, shape, camera, size, H, W, center, closeUp, fx0, fy0, fw0, fh0, invalidate])

  useFrame((state, dt) => {
    if (!goal.current) return
    const k = ease(dt, 6)
    camera.position.lerp(goal.current, k)
    // 바라보는 곳도 같이 옮겨야 칸으로 다가갈 때 화면이 튀지 않는다
    if (goalTarget.current) controls.current?.target.lerp(goalTarget.current, k)
    // 저절로 움직인 것은 손이 닿아 있어도 손으로 돌린 것으로 치지 않는다
    const h = held.current
    held.current = false
    controls.current?.update()
    held.current = h
    if (camera.position.distanceTo(goal.current) < 0.002) {
      if (goalTarget.current) controls.current?.target.copy(goalTarget.current)
      goal.current = null
      goalTarget.current = null
    } else state.invalidate()
  })

  // 손으로 돌린 각도를 모아 한 바퀴(360°)가 되면 알린다. 2초 쉬면 처음부터
  const spin = useRef({ sum: 0, last: 0, at: 0 })
  const onChange = () => {
    // 손이 움직였으면 가던 길을 멈추고 손을 따른다(누르기만 한 건 change 가 오지 않는다)
    if (held.current) {
      byHand.current = true
      goal.current = null
      goalTarget.current = null
    }
    const c = controls.current
    if (!c || !onSpin) return
    const a = c.getAzimuthalAngle()
    const s = spin.current
    const now = performance.now()
    if (now - s.at > 2000) s.sum = 0
    else {
      let d = a - s.last
      if (d > Math.PI) d -= Math.PI * 2
      if (d < -Math.PI) d += Math.PI * 2
      s.sum += d
    }
    s.last = a
    s.at = now
    if (Math.abs(s.sum) >= Math.PI * 2) {
      s.sum = 0
      onSpin()
    }
  }

  return (
    <OrbitControls
      ref={controls}
      onChange={onChange}
      onStart={() => (held.current = true)}
      onEnd={() => (held.current = false)}
      makeDefault
      enableDamping={false}
      minDistance={0.25}
      maxDistance={8}
      maxPolarAngle={Math.PI * 0.58}
    />
  )
}

// ---------- 바닥 그림자 ----------

/**
 * 두 겹: 넓고 옅은 번짐 + 바로 밑의 짙고 좁은 띠(떠 보이지 않게). 몸체와 문만 드리운다.
 * 문이 움직이는 동안에만 매 장면 다시 굽고, 멈추면 마지막으로 한 번 더 굽고 쉰다
 */
function FloorShadows({ shape, moving }: { shape: FridgeShape; moving: Set<string> }) {
  const [swinging, setSwinging] = useState(false)
  const invalidate = useThree((s) => s.invalidate)
  const group = useRef<THREE.Group>(null)
  const get = useThree((s) => s.get)
  // 그림자 카메라가 '장면'을 찍을 때만 몸체·문 층으로 좁힌다. 이어지는 번짐 단계는 기본 층을 써서 바로 되돌린다
  useLayoutEffect(() => {
    const mine = (cam: THREE.Camera) => cam.parent?.parent === group.current
    const { scene } = get()
    const { onBeforeRender, onAfterRender } = scene
    scene.onBeforeRender = (_gl, _scene, cam) => void (mine(cam) && cam.layers.set(SHADOW_LAYER))
    scene.onAfterRender = (_gl, _scene, cam) => void (mine(cam) && cam.layers.set(0))
    return () => {
      scene.onBeforeRender = onBeforeRender
      scene.onAfterRender = onAfterRender
    }
  }, [get])
  useEffect(() => invalidate(), [swinging, invalidate])
  useFrame(() => {
    if (moving.size > 0 !== swinging) setSwinging(moving.size > 0)
  })
  // 활짝 연 문 끝까지 들어가는 크기
  const reach = shape.depth / 1000 + 2 * Math.max(0, ...shape.doors.map((d) => (d.rect.w * shape.width) / 1000))
  const near = Math.max(shape.width / 1000, reach) + 0.4
  const far = near + 0.7
  const common = { resolution: LITE ? 256 : 512, frames: swinging ? Infinity : 1 }
  return (
    <group ref={group}>
      <ContactShadows {...common} position={[0, -0.001, 0]} scale={far} blur={6.6 / far} far={1.0} opacity={0.3} />
      <ContactShadows {...common} position={[0, -0.0005, 0]} scale={near} blur={1.06 / near} far={0.12} opacity={0.45} />
    </group>
  )
}

// ---------- 장면 ----------

export default function Fridge3D(props: Props) {
  const { fridgeId, shape, compartments, itemsByCompartment, selectedId, doorOpen, camera, cameraNonce, onSelect, onToggleDoor, onOpenItem, onEgg, egg, notes = [], onOpenNotes, photos = [], celebration } =
    props
  const H = shape.height / 1000
  // 어두운 화면: 바탕은 bg 토큰을 따르고, 흰 냉장고가 눈부시지 않게 빛을 60% 로
  useTheme()
  const light = sceneLight()
  const banner = celebration && celebration.banner !== false ? celebration : null
  // 냉장고를 한 바퀴 돌리면 문 자석이 통통 (이스터에그)
  const [spins, setSpins] = useState(0)
  const [moving] = useState(() => new Set<string>())

  const placed = compartments.filter((c) => c.layout)
  // 몸체 칸을 고르면 그 칸으로 다가간다. 큰 구역은 그림 자리 여러 개로 펼쳐져 있으니 모두 감싸는 상자로. 문 포켓은 문과 함께 움직여서 제외
  const picked = placed.filter((c) => baseId(c.id) === selectedId && !isDoorCompartment(c))
  const focus: Focus | null = (() => {
    if (!picked.length) return null
    const W = shape.width / 1000
    const iw = W - WALL * 2
    const ih = H - WALL * 2
    const x0 = Math.min(...picked.map((c) => c.layout!.x))
    const x1 = Math.max(...picked.map((c) => c.layout!.x + c.layout!.w))
    const y0 = Math.min(...picked.map((c) => c.layout!.y))
    const y1 = Math.max(...picked.map((c) => c.layout!.y + c.layout!.h))
    return { x: -W / 2 + WALL + ((x0 + x1) / 2) * iw, y: H - WALL - ((y0 + y1) / 2) * ih, w: (x1 - x0) * iw, h: (y1 - y0) * ih }
  })()
  const cabinet = placed.filter((c) => !isDoorCompartment(c))
  const pocketsByDoor = new Map<string, Compartment[]>()
  for (const c of placed.filter(isDoorCompartment)) {
    const d = doorOf(shape, c)
    if (d) pocketsByDoor.set(d.id, [...(pocketsByDoor.get(d.id) ?? []), c])
  }

  const warningsBehind = (door: DoorSpec) => {
    const n = { expired: 0, urgent: 0 }
    for (const c of placed) {
      for (const i of itemsBehindDoor(shape, door, c, itemsByCompartment.get(c.id) ?? [])) {
        const lv = expiryLevel(i.expiry_date)
        if (lv === 'expired' || lv === 'urgent') n[lv]++
      }
    }
    if (n.expired) return { level: 'expired' as const, count: n.expired }
    if (n.urgent) return { level: 'urgent' as const, count: n.urgent }
    return null
  }

  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      // 식품 색이 흐려지지 않는 톤 매핑(기본 ACES 는 채도를 뺀다)
      gl={{ toneMapping: THREE.NeutralToneMapping }}
      camera={{ fov: 35, near: 0.05, far: 50, position: [0, 1, 4] }}
      onPointerMissed={(e) => e.type === 'click' && onSelect(null)}
    >
      <color attach="background" args={[token('bg')]} />
      {/* 팬트리는 냉장고보다 살짝 따뜻한 빛 */}
      <hemisphereLight args={shape.wood ? ['#fff6ea', '#d9cbb6', 1.4 * light] : ['#ffffff', '#d8d6d0', 1.25 * light]} />
      <directionalLight position={[2, 4, 5]} intensity={1.35 * light} />
      <directionalLight position={[-3, 2, 2]} intensity={0.5 * light} />
      {!shape.wood && <pointLight position={[0, (shape.height / 1000) * 0.9, 0]} intensity={0.6 * light} distance={2} />}
      {/* 문 없는 팬트리는 '닫힘' 클로즈업 대상이 아니다 */}
      <CameraRig
        fridgeId={fridgeId}
        shape={shape}
        preset={camera}
        nonce={cameraNonce}
        closed={shape.doors.length > 0 && !shape.doors.some((d) => doorOpen[d.id])}
        focus={focus}
        onSpin={() => setSpins((n) => n + 1)}
      />

      <Cabinet shape={shape} />
      {banner && !shape.doors.some((d) => doorOpen[d.id]) && <CelebrationBanner shape={shape} celebration={banner} />}
      <CeilingLight shape={shape} onEgg={onEgg} />
      {egg && (
        <sprite position={[0, H * 0.9, 0.05]} scale={[0.14, 0.14, 1]}>
          <spriteMaterial map={eggTexture()} transparent />
        </sprite>
      )}
      {cabinet.map((c) => (
        <CabinetCompartment
          key={c.id}
          c={c}
          shape={shape}
          items={itemsByCompartment.get(c.id) ?? []}
          selected={selectedId === baseId(c.id)}
          onSelect={onSelect}
          onOpen={onOpenItem}
        />
      ))}
      {shape.doors.map((d) => (
        <Door
          key={d.id}
          door={d}
          shape={shape}
          open={doorOpen[d.id] ?? false}
          pockets={pocketsByDoor.get(d.id) ?? []}
          itemsByCompartment={itemsByCompartment}
          hiddenWarnings={warningsBehind(d)}
          selectedId={selectedId}
          onToggle={() => onToggleDoor(d.id)}
          onSelect={onSelect}
          onOpen={onOpenItem}
          notes={d === shape.doors[0] ? notes : undefined}
          photos={d === (shape.doors[1] ?? shape.doors[0]) ? photos : undefined}
          drop={banner ? 0.11 : 0}
          bannerH={banner ? ((shape.width / 1000) * 0.86 * 260) / 1040 : 0}
          dayMagnet={celebration?.magnet}
          bounce={spins}
          onOpenNotes={onOpenNotes}
          moving={moving}
        />
      ))}
      <FloorShadows shape={shape} moving={moving} />
    </Canvas>
  )
}
