import { Suspense, useEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import type { LookVariant } from '../lib/foodLook'
import { buildFood } from '../lib/foodBuild'
import { finishFood } from '../lib/foodFinish'
import { isBuiltFood, MODEL_SCALE, type FoodModel, type ModelKey } from '../lib/model3d'

const CONTAINER_URL = import.meta.glob<string>('../assets/container3d/*.glb', { query: '?url', import: 'default', eager: true })
const FOOD_URL = import.meta.glob<string>('../assets/food3d/*.glb', { query: '?url', import: 'default', eager: true })

// 장면이 열릴 때 모델을 미리 받아 둔다(식품이 늘 때마다 깜빡이지 않게). 모델 하나가 늦어도 그 자리만 비운다
Object.values({ ...CONTAINER_URL, ...FOOD_URL }).forEach((u) => useGLTF.preload(u, false, false))

const sizeOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3())

/** 용기 모델. 노드 재질 이름: tint_body 는 몸통 색, tint_band 는 띠 색, 나머지는 모델에 정해진 색 그대로 */
function ContainerModel({ name, s, color, band }: { name: string; s: number; color: string; band?: string }) {
  const { scene } = useGLTF(CONTAINER_URL[`../assets/container3d/${name}.glb`], false, false)
  const root = useMemo(() => {
    const c = scene.clone(true)
    const hide: THREE.Object3D[] = []
    c.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const mat = (m.material as THREE.MeshStandardMaterial).clone()
      m.material = mat
      if (mat.name === 'tint_body') mat.color.set(color)
      else if (mat.name === 'tint_band') {
        if (band) mat.color.set(band)
        else hide.push(m) // 라벨이 없는 식품은 띠를 숨긴다
      }
    })
    hide.forEach((o) => (o.visible = false))
    return c
  }, [scene, color, band])
  useEffect(() => () => root.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose()), [root])
  const foot = useMemo(() => sizeOf(scene), [scene])
  return <Placed root={root} foot={foot} k={s} />
}

/** 식품 모델: 납품 파일이나 코드로 빚은 모형에 표면 마감을 입힌다. 모양·재질은 같은 식품끼리 함께 쓴다 */
function FoodGlb({ name, s }: { name: FoodModel; s: number }) {
  const { scene } = useGLTF(FOOD_URL[`../assets/food3d/${name}.glb`], false, false)
  return <FoodMesh name={name} scene={scene} s={s} />
}

function FoodMesh({ name, scene, s }: { name: FoodModel; scene: THREE.Object3D; s: number }) {
  const root = useMemo(() => finishFood(name, scene).clone(true), [name, scene])
  const foot = useMemo(() => sizeOf(scene), [scene])
  return <Placed root={root} foot={foot} k={s * (MODEL_SCALE[name] ?? 1)} />
}

function Placed({ root, foot, k }: { root: THREE.Object3D; foot: THREE.Vector3; k: number }) {
  return (
    <>
      {/* 함께 쓰는 모양·재질이라 자리에서 치워도 버리지 않는다 */}
      <primitive object={root} scale={k} dispose={null} />
      <SoftShadow w={foot.x * k} d={foot.z * k} />
    </>
  )
}

let shadowMap: THREE.CanvasTexture | null = null
/** 가운데가 진하고 가장자리로 사라지는 둥근 그림자 */
function softShadowMap() {
  if (shadowMap) return shadowMap
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(0,0,0,1)')
  grad.addColorStop(0.55, 'rgba(0,0,0,.75)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return (shadowMap = new THREE.CanvasTexture(c))
}

/** 접지 그림자: 식품 바닥 크기에 맞춰 선반 위에 '놓인' 느낌 */
function SoftShadow({ w, d }: { w: number; d: number }) {
  return (
    <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[w * 1.3, d * 1.3]} />
      <meshBasicMaterial map={softShadowMap()} transparent opacity={0.34} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** 낱개 채소·과일의 특징 모양. 꼭지·잎은 모두 같은 초록(LEAF) */
const LEAF = '#4f7a3a'

function Produce({ variant, s, color }: { variant: LookVariant; s: number; color: string }) {
  const body = <meshStandardMaterial color={color} roughness={0.55} />
  switch (variant) {
    case 'apple':
      return (
        <group>
          <mesh position={[0, s * 0.28, 0]} scale={[1, 0.92, 1]}>
            <sphereGeometry args={[s * 0.3, 24, 16]} />
            {body}
          </mesh>
          <mesh position={[0, s * 0.58, 0]}>
            <cylinderGeometry args={[s * 0.012, s * 0.016, s * 0.1, 8]} />
            <meshStandardMaterial color={LEAF} roughness={0.6} />
          </mesh>
          <mesh position={[s * 0.07, s * 0.58, 0]} rotation={[0, 0, -0.5]} scale={[1, 0.4, 0.7]}>
            <sphereGeometry args={[s * 0.06, 12, 8]} />
            <meshStandardMaterial color={LEAF} roughness={0.6} />
          </mesh>
        </group>
      )
    case 'carrot':
      return (
        <group>
          <mesh position={[0, s * 0.3, 0]} rotation={[0, 0, Math.PI / 2.6]}>
            <coneGeometry args={[s * 0.15, s * 0.7, 16]} />
            {body}
          </mesh>
          <mesh position={[-s * 0.16, s * 0.52, 0]}>
            <sphereGeometry args={[s * 0.07, 10, 8]} />
            <meshStandardMaterial color={LEAF} roughness={0.6} />
          </mesh>
        </group>
      )
    case 'long':
      return (
        <group>
          <mesh position={[0, s * 0.17, 0]} rotation={[0, 0.5, Math.PI / 2]}>
            <cylinderGeometry args={[s * 0.14, s * 0.12, s * 0.8, 20]} />
            {body}
          </mesh>
          <mesh position={[0, s * 0.17, s * 0.28]} rotation={[0, 0.5, Math.PI / 2]}>
            <cylinderGeometry args={[s * 0.07, s * 0.07, s * 0.3, 12]} />
            <meshStandardMaterial color={LEAF} roughness={0.6} />
          </mesh>
        </group>
      )
    case 'potato':
      return (
        <mesh position={[0, s * 0.2, 0]} scale={[1.25, 0.85, 0.95]} rotation={[0, 0.4, 0]}>
          <sphereGeometry args={[s * 0.24, 20, 14]} />
          {body}
        </mesh>
      )
    case 'banana':
      return (
        <group>
          {[-1, 0, 1].map((i) => (
            <mesh key={i} position={[i * s * 0.22, s * 0.18 + Math.abs(i) * s * 0.02, 0]} rotation={[0, 0, Math.PI / 2 + i * 0.25]} scale={[1, 1, 0.75]}>
              <capsuleGeometry args={[s * 0.07, s * 0.55, 6, 14]} />
              {body}
            </mesh>
          ))}
        </group>
      )
    case 'label':
      return null
  }
}

/**
 * 식품·용기 3D. 용기·식품 모델(GLB)이 있으면 그것을, 없는 낱개 채소·과일은 기본 도형으로 그린다.
 * s 는 바닥 한 변 기준 크기, 원점은 바닥 가운데.
 */
export function Container3D({ s, color, variant, band, model }: { s: number; color: string; variant?: LookVariant; band?: string; model?: ModelKey | null }) {
  if (model)
    return (
      <Suspense fallback={null}>
        {model.kind === 'container' ? (
          <ContainerModel name={model.name} s={s} color={color} band={band} />
        ) : isBuiltFood(model.name) ? (
          <FoodMesh name={model.name} scene={buildFood(model.name)} s={s} />
        ) : (
          <FoodGlb name={model.name} s={s} />
        )}
      </Suspense>
    )
  // 모델이 없는 낱개 채소·과일은 기본 도형으로
  return (
    <>
      {variant && variant !== 'label' ? (
        <Produce variant={variant} s={s} color={color} />
      ) : (
        <mesh position={[0, s * 0.3, 0]}>
          <sphereGeometry args={[s * 0.3, 24, 16]} />
          <meshStandardMaterial color={color} roughness={0.7} />
        </mesh>
      )}
      <SoftShadow w={s * 0.62} d={s * 0.6} />
    </>
  )
}
