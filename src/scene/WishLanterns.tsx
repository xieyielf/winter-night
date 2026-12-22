import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { soundEngine } from '../audio/soundEngine'
import { interactionBus, type WishLanternItem } from '../interaction/interactionBus'
import { STILL_TIME, TIMELINE, TREE_BASE_Y, smooth } from '../timeline'

const ANCHOR_POS: [number, number, number] = [-1.85, TREE_BASE_Y + 0.68, 3.15]

function createLanternMaterials() {
  const paperMat = new THREE.MeshStandardMaterial({
    color: '#ffe2ad',
    emissive: '#ff9c3b',
    emissiveIntensity: 1.25,
    roughness: 0.55,
    metalness: 0.05,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  })
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#d9a44a',
    emissive: '#784c14',
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.78,
    transparent: true,
    opacity: 0.95,
  })
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#fff6d6',
    transparent: true,
    opacity: 0.96,
    toneMapped: false,
  })
  return { paperMat, rimMat, flameMat }
}

/**
 * Diegetic 3D warm paper sky-lantern floating at the front-left of the tree skirt
 * (symmetrical to the front-right ornament gift box).
 * - Single click: open composer to write & launch a wish.
 * - Double click: clear & reset all launched wish lanterns (no extra UI buttons).
 */
function LanternAnchor({
  reducedMotion,
  onOpenWishComposer,
  onResetWishes,
}: {
  reducedMotion: boolean
  onOpenWishComposer: () => void
  onResetWishes: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const flameRef = useRef<THREE.Mesh>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const clickTimerRef = useRef<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)
  const interactiveRef = useRef(false)

  const bodyGeo = useMemo(() => new THREE.CylinderGeometry(0.24, 0.14, 0.44, 14, 1, true), [])
  const capGeo = useMemo(() => new THREE.CylinderGeometry(0.11, 0.24, 0.08, 14), [])
  const ringGeo = useMemo(() => new THREE.TorusGeometry(0.14, 0.011, 8, 20), [])
  const flameGeo = useMemo(() => new THREE.SphereGeometry(0.058, 10, 10), [])
  const { paperMat, rimMat, flameMat } = useMemo(createLanternMaterials, [])

  useEffect(() => {
    if (!hovered) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered])

  useEffect(() => () => {
    if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current)
    bodyGeo.dispose()
    capGeo.dispose()
    ringGeo.dispose()
    flameGeo.dispose()
    paperMat.dispose()
    rimMat.dispose()
    flameMat.dispose()
  }, [bodyGeo, capGeo, ringGeo, flameGeo, paperMat, rimMat, flameMat])

  useFrame(({ clock }, delta) => {
    if (!groupRef.current) return
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const reveal = reducedMotion ? 1 : smooth((time - TIMELINE.keepsakeStart) / TIMELINE.keepsakeDuration)
    interactiveRef.current = reveal > 0.35
    groupRef.current.visible = reveal > 0.01
    if (!groupRef.current.visible) return

    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, delta * 9)
    const bob = reducedMotion ? 0 : Math.sin(time * 1.45 + 0.7) * 0.055
    groupRef.current.position.set(ANCHOR_POS[0], ANCHOR_POS[1] + bob + hoverAmt.current * 0.1, ANCHOR_POS[2])
    groupRef.current.rotation.y = reducedMotion ? 0 : time * 0.35
    groupRef.current.scale.setScalar((0.86 + 0.14 * reveal) * (1 + hoverAmt.current * 0.09))

    const flicker = 0.92 + 0.08 * Math.sin(time * 7.2) + interactionBus.audioBeat * 0.22
    paperMat.opacity = 0.88 * reveal
    paperMat.emissiveIntensity = (1.15 + hoverAmt.current * 0.85) * flicker
    rimMat.opacity = 0.94 * reveal
    flameMat.opacity = 0.96 * reveal

    if (flameRef.current) {
      flameRef.current.scale.setScalar(0.92 + 0.12 * Math.sin(time * 8.5))
    }
    if (lightRef.current) {
      lightRef.current.intensity = (1.1 + hoverAmt.current * 0.95) * reveal * flicker
    }
  })

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactiveRef.current) return
    event.stopPropagation()
    interactionBus.notifyUserInteraction()

    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
      soundEngine.playOrnamentHang(true)
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2
        interactionBus.emitTrailPoint({
          x: ANCHOR_POS[0] + Math.cos(ang) * 0.28,
          y: ANCHOR_POS[1] + 0.1 + Math.sin(ang) * 0.2,
          z: ANCHOR_POS[2] + Math.sin(ang) * 0.28,
          color: 'gold',
        })
      }
      onResetWishes()
      return
    }

    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null
      onOpenWishComposer()
    }, 230)
  }

  return (
    <group
      ref={groupRef}
      position={ANCHOR_POS}
      visible={false}
      onClick={handleClick}
      onPointerOver={(event) => {
        if (!interactiveRef.current) return
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh geometry={bodyGeo} material={paperMat} />
      <mesh geometry={capGeo} material={paperMat} position={[0, 0.26, 0]} />
      <mesh geometry={ringGeo} material={rimMat} position={[0, -0.22, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh geometry={ringGeo} material={rimMat} position={[0, 0.22, 0]} rotation={[Math.PI / 2, 0, 0]} scale={1.68} />
      <mesh ref={flameRef} geometry={flameGeo} material={flameMat} position={[0, -0.1, 0]} />
      <pointLight ref={lightRef} color="#ffbc5c" intensity={0} distance={4.8} decay={2} />
    </group>
  )
}

function FloatingWishLantern({
  item,
  reducedMotion,
  isNew,
  onSelectWish,
}: {
  item: WishLanternItem
  reducedMotion: boolean
  isNew: boolean
  onSelectWish: (item: WishLanternItem) => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)
  const ageRef = useRef(isNew ? 0 : 12)
  const lastTrailRef = useRef(0)

  const bodyGeo = useMemo(() => new THREE.CylinderGeometry(0.22, 0.13, 0.40, 12, 1, true), [])
  const capGeo = useMemo(() => new THREE.CylinderGeometry(0.10, 0.22, 0.075, 12), [])
  const flameGeo = useMemo(() => new THREE.SphereGeometry(0.055, 8, 8), [])
  const { paperMat, rimMat, flameMat } = useMemo(createLanternMaterials, [])

  useEffect(() => {
    if (!hovered) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered])

  useEffect(() => () => {
    bodyGeo.dispose()
    capGeo.dispose()
    flameGeo.dispose()
    paperMat.dispose()
    rimMat.dispose()
    flameMat.dispose()
  }, [bodyGeo, capGeo, flameGeo, paperMat, rimMat, flameMat])

  useFrame(({ clock }, delta) => {
    if (!groupRef.current) return
    const dt = Math.min(0.05, delta)
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const reveal = reducedMotion ? 1 : smooth((time - TIMELINE.keepsakeStart) / TIMELINE.keepsakeDuration)
    groupRef.current.visible = reveal > 0.02
    if (!groupRef.current.visible) return

    ageRef.current += dt
    const ascent = reducedMotion ? 1 : smooth(ageRef.current / 6.2)

    // Spirals upward around the fir tree from the anchor, then drifts serenely in the starry sky
    const startAng = Math.atan2(ANCHOR_POS[2], ANCHOR_POS[0])
    const startRad = Math.hypot(ANCHOR_POS[0], ANCHOR_POS[2])
    const orbitAng = item.angleOffset + time * 0.055
    const swirlAng = THREE.MathUtils.lerp(startAng, orbitAng + Math.PI * 1.4, ascent)
    const rad = THREE.MathUtils.lerp(startRad, item.orbitRadius, ascent)
    const bob = reducedMotion ? 0 : Math.sin(time * 0.9 + item.angleOffset * 2.3) * 0.22
    const y = THREE.MathUtils.lerp(ANCHOR_POS[1] + 0.15, item.targetY, ascent) + bob

    const x = Math.cos(swirlAng) * rad
    const z = Math.sin(swirlAng) * rad
    groupRef.current.position.set(x, y, z)
    groupRef.current.rotation.y = -swirlAng + time * 0.25

    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, dt * 9)
    const scale = (0.72 + 0.28 * ascent) * (1 + hoverAmt.current * 0.22)
    groupRef.current.scale.setScalar(scale)

    const flicker = 0.92 + 0.08 * Math.sin(time * 6.5 + item.angleOffset) + interactionBus.audioBeat * 0.24
    paperMat.opacity = 0.88 * reveal
    paperMat.emissiveIntensity = (1.3 + hoverAmt.current * 1.0) * flicker
    flameMat.opacity = 0.96 * reveal

    // Emit gentle golden embers during the initial launch ascent
    if (isNew && ascent < 0.95 && ageRef.current - lastTrailRef.current > 0.12) {
      lastTrailRef.current = ageRef.current
      interactionBus.emitTrailPoint({ x, y: y - 0.24, z, color: 'gold' })
    }
  })

  return (
    <group
      ref={groupRef}
      visible={false}
      onClick={(event) => {
        event.stopPropagation()
        interactionBus.notifyUserInteraction()
        onSelectWish(item)
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh geometry={bodyGeo} material={paperMat} />
      <mesh geometry={capGeo} material={paperMat} position={[0, 0.24, 0]} />
      <mesh geometry={flameGeo} material={flameMat} position={[0, -0.08, 0]} />
    </group>
  )
}

export default function WishLanterns({
  reducedMotion,
  wishes,
  recentWishIds,
  onOpenWishComposer,
  onSelectWish,
  onResetWishes,
}: {
  reducedMotion: boolean
  wishes: WishLanternItem[]
  recentWishIds: ReadonlySet<string>
  onOpenWishComposer: () => void
  onSelectWish: (item: WishLanternItem) => void
  onResetWishes: () => void
}) {
  return (
    <group>
      <LanternAnchor
        reducedMotion={reducedMotion}
        onOpenWishComposer={onOpenWishComposer}
        onResetWishes={onResetWishes}
      />
      {wishes.map((item) => (
        <FloatingWishLantern
          key={item.id}
          item={item}
          reducedMotion={reducedMotion}
          isNew={recentWishIds.has(item.id)}
          onSelectWish={onSelectWish}
        />
      ))}
    </group>
  )
}
