import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { soundEngine } from '../audio/soundEngine'
import {
  interactionBus,
  type OrnamentKind,
  type PlacedOrnament,
} from '../interaction/interactionBus'
import { STILL_TIME, TIMELINE, TREE_BASE_Y, smooth } from '../timeline'

const GIFT_BOX_POS: [number, number, number] = [1.85, TREE_BASE_Y + 0.18, 3.15]
const ORNAMENT_KINDS: OrnamentKind[] = ['bauble', 'heart', 'snowflake', 'bell']

function createHeartGeometry() {
  const shape = new THREE.Shape()
  shape.moveTo(0, -0.10)
  shape.bezierCurveTo(0.11, -0.02, 0.14, 0.09, 0.065, 0.12)
  shape.bezierCurveTo(0.02, 0.135, 0, 0.095, 0, 0.072)
  shape.bezierCurveTo(0, 0.095, -0.02, 0.135, -0.065, 0.12)
  shape.bezierCurveTo(-0.14, 0.09, -0.11, -0.02, 0, -0.10)

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 3,
    curveSegments: 14,
  })
  geo.center()
  return geo
}

type SharedOrnamentResources = {
  baubleGeo: THREE.SphereGeometry
  capGeo: THREE.CylinderGeometry
  heartGeo: THREE.ExtrudeGeometry
  flakeArmGeo: THREE.BoxGeometry
  bellBodyGeo: THREE.CylinderGeometry
  bellClapperGeo: THREE.SphereGeometry
  goldCapMat: THREE.MeshStandardMaterial
  baubleMats: THREE.MeshPhysicalMaterial[]
  heartMat: THREE.MeshStandardMaterial
  flakeMat: THREE.MeshStandardMaterial
  bellMat: THREE.MeshStandardMaterial
  dispose: () => void
}

function createSharedOrnamentResources(): SharedOrnamentResources {
  const baubleGeo = new THREE.SphereGeometry(0.13, 18, 14)
  const capGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.04, 10)
  const heartGeo = createHeartGeometry()
  const flakeArmGeo = new THREE.BoxGeometry(0.24, 0.024, 0.018)
  const bellBodyGeo = new THREE.CylinderGeometry(0.045, 0.11, 0.16, 14, 1, false)
  const bellClapperGeo = new THREE.SphereGeometry(0.032, 10, 8)

  const goldCapMat = new THREE.MeshStandardMaterial({
    color: '#f2d07e',
    emissive: '#8f6418',
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.9,
  })

  const baubleColors = ['#b82339', '#e5b85c', '#1f7a5a', '#d45c7a']
  const baubleMats = baubleColors.map((hex) => new THREE.MeshPhysicalMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity: 0.34,
    roughness: 0.12,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  }))

  const heartMat = new THREE.MeshStandardMaterial({
    color: '#ffe3a3',
    emissive: '#ffbe4f',
    emissiveIntensity: 1.15,
    roughness: 0.18,
    metalness: 0.72,
    toneMapped: false,
  })

  const flakeMat = new THREE.MeshStandardMaterial({
    color: '#eef8ff',
    emissive: '#9ad4ff',
    emissiveIntensity: 1.1,
    roughness: 0.16,
    metalness: 0.35,
    toneMapped: false,
  })

  const bellMat = new THREE.MeshStandardMaterial({
    color: '#f7d881',
    emissive: '#c48d2c',
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.92,
  })

  return {
    baubleGeo,
    capGeo,
    heartGeo,
    flakeArmGeo,
    bellBodyGeo,
    bellClapperGeo,
    goldCapMat,
    baubleMats,
    heartMat,
    flakeMat,
    bellMat,
    dispose: () => {
      baubleGeo.dispose()
      capGeo.dispose()
      heartGeo.dispose()
      flakeArmGeo.dispose()
      bellBodyGeo.dispose()
      bellClapperGeo.dispose()
      goldCapMat.dispose()
      baubleMats.forEach((m) => m.dispose())
      heartMat.dispose()
      flakeMat.dispose()
      bellMat.dispose()
    },
  }
}

function OrnamentGlyph({
  kind,
  seed,
  res,
}: {
  kind: OrnamentKind
  seed: number
  res: SharedOrnamentResources
}) {
  if (kind === 'bauble') {
    const mat = res.baubleMats[Math.floor(seed * res.baubleMats.length) % res.baubleMats.length]
    return (
      <group>
        <mesh geometry={res.baubleGeo} material={mat} />
        <mesh geometry={res.capGeo} material={res.goldCapMat} position={[0, 0.135, 0]} />
      </group>
    )
  }
  if (kind === 'heart') {
    return <mesh geometry={res.heartGeo} material={res.heartMat} scale={1.15} />
  }
  if (kind === 'snowflake') {
    return (
      <group>
        <mesh geometry={res.flakeArmGeo} material={res.flakeMat} />
        <mesh geometry={res.flakeArmGeo} material={res.flakeMat} rotation={[0, 0, Math.PI / 3]} />
        <mesh geometry={res.flakeArmGeo} material={res.flakeMat} rotation={[0, 0, -Math.PI / 3]} />
      </group>
    )
  }
  return (
    <group>
      <mesh geometry={res.bellBodyGeo} material={res.bellMat} />
      <mesh geometry={res.bellClapperGeo} material={res.goldCapMat} position={[0, -0.085, 0]} />
    </group>
  )
}

function PlacedOrnamentMesh({
  item,
  res,
  decorateMode,
  reducedMotion,
  isNew,
  onRemove,
}: {
  item: PlacedOrnament
  res: SharedOrnamentResources
  decorateMode: boolean
  reducedMotion: boolean
  isNew: boolean
  onRemove: (id: string) => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const ageRef = useRef(isNew ? 0 : 5)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    if (!hovered || !decorateMode) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered, decorateMode])

  useFrame(({ clock }, delta) => {
    if (!groupRef.current) return
    const dt = Math.min(0.05, delta)
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const reveal = reducedMotion ? 1 : smooth((time - TIMELINE.transformScanStart - 1.2) / 1.4)
    groupRef.current.visible = reveal > 0.02
    if (!groupRef.current.visible) return

    ageRef.current += dt
    // Bouncy spring pop-in when freshly hung
    const t = Math.min(1, ageRef.current / 0.45)
    const bounce = t >= 1 ? 1 : 1 - Math.exp(-t * 8) * Math.cos(t * 14)

    // Base position on outer fir bough synchronized with tree self-rotation + gentle breeze sway
    const displayAngle = item.angle - interactionBus.treeRotationY
    let x = Math.cos(displayAngle) * item.radius
    let z = Math.sin(displayAngle) * item.radius
    let y = item.y

    const phase = item.seed * Math.PI * 2
    x += Math.sin(time * 0.45 + phase + y * 0.36) * 0.015
    z += Math.cos(time * 0.38 + phase + y * 0.36) * 0.015

    // Synchronize smoothly with the tree's galaxy vortex scatter!
    const sc = interactionBus.scatterAmount
    if (sc > 0.001) {
      const s = sc * sc * (3 - 2 * sc)
      const swirlAng = s * 5.0 + phase * 0.25 * s
      const cs = Math.cos(swirlAng)
      const sn = Math.sin(swirlAng)
      const rx = x * cs - z * sn
      const rz = x * sn + z * cs
      const expand = 1 + s * 2.75
      x = rx * expand + Math.cos(phase * 3.7) * s * 1.4
      z = rz * expand + Math.sin(phase * 4.1) * s * 1.4
      y += (Math.sin(phase * 2.9 + time * 0.55) * 2.0 + 0.85) * s
    }

    const beatScale = 1 + interactionBus.audioBeat * 0.1
    const hoverScale = decorateMode && hovered ? 1.22 : 1.0
    groupRef.current.position.set(x, y, z)
    groupRef.current.rotation.y = -displayAngle + Math.PI * 0.5 + Math.sin(time * 1.1 + phase) * 0.22
    groupRef.current.rotation.z = Math.sin(time * 1.4 + phase) * 0.08
    groupRef.current.scale.setScalar(Math.max(0.001, reveal * bounce * beatScale * hoverScale))
  })

  return (
    <group
      ref={groupRef}
      visible={false}
      onClick={(event) => {
        if (!decorateMode) return
        event.stopPropagation()
        soundEngine.playOrnamentHang(true)
        onRemove(item.id)
      }}
      onPointerOver={(event) => {
        if (!decorateMode) return
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <OrnamentGlyph kind={item.kind} seed={item.seed} res={res} />
    </group>
  )
}

function SwatchOrb({
  kind,
  index,
  selected,
  openAmt,
  res,
  onSelect,
}: {
  kind: OrnamentKind
  index: number
  selected: boolean
  openAmt: React.MutableRefObject<number>
  res: SharedOrnamentResources
  onSelect: (kind: OrnamentKind) => void
}) {
  const ref = useRef<THREE.Group>(null)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    if (!hovered) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered])

  useFrame(({ clock }) => {
    if (!ref.current) return
    const open = openAmt.current
    ref.current.visible = open > 0.05
    if (!ref.current.visible) return

    const time = clock.elapsedTime
    // Semicircular fan floating neatly above the open gift box
    const t = (index - 1.5) / 1.5
    const x = t * 0.52 * open
    const y = (0.62 + (1 - t * t) * 0.16 + (selected ? 0.09 : 0)) * open + Math.sin(time * 2.2 + index) * 0.025
    const z = (0.14 - Math.abs(t) * 0.14) * open

    ref.current.position.set(x, y, z)
    ref.current.rotation.y = time * (selected ? 1.8 : 0.75) + index
    const sc = open * (selected ? 1.12 : 0.78) * (hovered ? 1.18 : 1.0)
    ref.current.scale.setScalar(Math.max(0.001, sc))
  })

  return (
    <group
      ref={ref}
      visible={false}
      onClick={(event) => {
        event.stopPropagation()
        soundEngine.playOrnamentHang(false)
        onSelect(kind)
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <OrnamentGlyph kind={kind} seed={index * 0.25} res={res} />
    </group>
  )
}

/**
 * Diegetic 3D velvet & 24K gold Christmas gift box at the front-right of the tree skirt:
 * - Click to open lid & enter DIY ornament decorating mode (4 floating 3D ornament swatches fan out above the box).
 * - Click swatches to pick bauble / heart / snowflake / bell, then click anywhere on the tree canopy to hang.
 * - Click any placed ornament while in decorate mode to remove it; double-click open box to clear all.
 */
export default function OrnamentDecorator({
  reducedMotion,
  decorateMode,
  activeKind,
  ornaments,
  recentOrnamentIds,
  onToggleDecorateMode,
  onSelectKind,
  onRemoveOrnament,
  onClearOrnaments,
}: {
  reducedMotion: boolean
  decorateMode: boolean
  activeKind: OrnamentKind
  ornaments: PlacedOrnament[]
  recentOrnamentIds: ReadonlySet<string>
  onToggleDecorateMode: () => void
  onSelectKind: (kind: OrnamentKind) => void
  onRemoveOrnament: (id: string) => void
  onClearOrnaments: () => void
}) {
  const boxGroupRef = useRef<THREE.Group>(null)
  const lidGroupRef = useRef<THREE.Group>(null)
  const boxLightRef = useRef<THREE.PointLight>(null)
  const clickTimerRef = useRef<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)
  const openAmt = useRef(0)
  const interactiveRef = useRef(false)

  const res = useMemo(createSharedOrnamentResources, [])

  const boxGeo = useMemo(() => new RoundedBoxGeometry(0.46, 0.34, 0.46, 2, 0.025), [])
  const lidGeo = useMemo(() => new RoundedBoxGeometry(0.50, 0.085, 0.50, 2, 0.02), [])
  const ribbonXGeo = useMemo(() => new THREE.BoxGeometry(0.475, 0.348, 0.068), [])
  const ribbonZGeo = useMemo(() => new THREE.BoxGeometry(0.068, 0.348, 0.475), [])
  const bowGeo = useMemo(() => new THREE.TorusGeometry(0.075, 0.018, 8, 16), [])

  const velvetMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#7a192b',
    emissive: '#380914',
    emissiveIntensity: 0.38,
    roughness: 0.52,
    metalness: 0.14,
    transparent: true,
    opacity: 0,
  }), [])

  const ribbonMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#f2d07e',
    emissive: '#a1731e',
    emissiveIntensity: 0.48,
    roughness: 0.24,
    metalness: 0.86,
    transparent: true,
    opacity: 0,
  }), [])

  useEffect(() => {
    if (!hovered) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered])

  useEffect(() => () => {
    if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current)
    res.dispose()
    boxGeo.dispose()
    lidGeo.dispose()
    ribbonXGeo.dispose()
    ribbonZGeo.dispose()
    bowGeo.dispose()
    velvetMat.dispose()
    ribbonMat.dispose()
  }, [res, boxGeo, lidGeo, ribbonXGeo, ribbonZGeo, bowGeo, velvetMat, ribbonMat])

  useFrame(({ clock }, delta) => {
    if (!boxGroupRef.current) return
    const dt = Math.min(0.05, delta)
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const reveal = reducedMotion ? 1 : smooth((time - TIMELINE.keepsakeStart) / TIMELINE.keepsakeDuration)
    interactiveRef.current = reveal > 0.35
    boxGroupRef.current.visible = reveal > 0.01
    if (!boxGroupRef.current.visible) return

    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, dt * 9)
    openAmt.current += ((decorateMode ? 1 : 0) - openAmt.current) * Math.min(1, dt * 7)

    boxGroupRef.current.position.set(
      GIFT_BOX_POS[0],
      GIFT_BOX_POS[1] + hoverAmt.current * 0.055,
      GIFT_BOX_POS[2],
    )
    boxGroupRef.current.scale.setScalar((0.88 + 0.12 * reveal) * (1 + hoverAmt.current * 0.06))

    velvetMat.opacity = reveal
    velvetMat.emissiveIntensity = 0.38 + openAmt.current * 0.42 + hoverAmt.current * 0.35
    ribbonMat.opacity = reveal
    ribbonMat.emissiveIntensity = 0.48 + openAmt.current * 0.72 + hoverAmt.current * 0.65

    if (lidGroupRef.current) {
      lidGroupRef.current.rotation.x = -openAmt.current * 1.12
    }
    if (boxLightRef.current) {
      boxLightRef.current.intensity = (0.3 + openAmt.current * 1.85 + hoverAmt.current * 0.6) * reveal
    }
  })

  const handleBoxClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactiveRef.current) return
    event.stopPropagation()
    interactionBus.notifyUserInteraction()

    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
      if (decorateMode && ornaments.length > 0) {
        soundEngine.playOrnamentHang(true)
        onClearOrnaments()
      }
      return
    }

    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null
      soundEngine.playOrnamentHang(decorateMode)
      onToggleDecorateMode()
    }, 220)
  }

  return (
    <group>
      {/* Diegetic 3D Christmas ornament treasure box */}
      <group
        ref={boxGroupRef}
        position={GIFT_BOX_POS}
        rotation={[0, -0.42, 0]}
        visible={false}
      >
        <group
          onClick={handleBoxClick}
          onPointerOver={(event) => {
            if (!interactiveRef.current) return
            event.stopPropagation()
            setHovered(true)
          }}
          onPointerOut={() => setHovered(false)}
        >
          <mesh geometry={boxGeo} material={velvetMat} />
          <mesh geometry={ribbonXGeo} material={ribbonMat} />
          <mesh geometry={ribbonZGeo} material={ribbonMat} />

          {/* Hinged lid pivoting from the rear top edge */}
          <group ref={lidGroupRef} position={[0, 0.17, -0.23]}>
            <mesh geometry={lidGeo} material={velvetMat} position={[0, 0.04, 0.23]} />
            <mesh geometry={bowGeo} material={ribbonMat} position={[-0.06, 0.11, 0.23]} rotation={[0.25, 0.35, 0.45]} />
            <mesh geometry={bowGeo} material={ribbonMat} position={[0.06, 0.11, 0.23]} rotation={[0.25, -0.35, -0.45]} />
          </group>
        </group>

        {/* 4 Diegetic 3D floating swatch ornaments rising out of the open box */}
        {ORNAMENT_KINDS.map((kind, idx) => (
          <SwatchOrb
            key={kind}
            kind={kind}
            index={idx}
            selected={activeKind === kind}
            openAmt={openAmt}
            res={res}
            onSelect={onSelectKind}
          />
        ))}

        <pointLight ref={boxLightRef} color="#ffd87e" intensity={0} distance={4.5} decay={2} position={[0, 0.48, 0]} />
      </group>

      {/* User-hung 3D ornaments on the fir canopy */}
      {ornaments.map((item) => (
        <PlacedOrnamentMesh
          key={item.id}
          item={item}
          res={res}
          decorateMode={decorateMode}
          reducedMotion={reducedMotion}
          isNew={recentOrnamentIds.has(item.id)}
          onRemove={onRemoveOrnament}
        />
      ))}
    </group>
  )
}
