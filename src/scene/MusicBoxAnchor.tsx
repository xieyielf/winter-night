import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { soundEngine } from '../audio/soundEngine'
import { interactionBus } from '../interaction/interactionBus'
import { STILL_TIME, TIMELINE, TREE_BASE_Y, mulberry32, smooth } from '../timeline'

const MUSIC_BOX_POS: [number, number, number] = [-2.75, TREE_BASE_Y + 0.11, 1.75]
const NOTE_SPARK_COUNT = 28

/**
 * Diegetic 3D crystal snow-star music box mirroring the right-side KeepsakeCard:
 * - Single click: play / pause music (prefers EXO "The First Snow" from public/audio/first-snow.mp3
 *   or dropped local audio, falling back seamlessly to procedural winter celesta music box).
 * - Double click: open local audio file picker to load EXO "The First Snow" directly.
 */
export default function MusicBoxAnchor({
  reducedMotion,
  musicPlaying,
  onPickAudioFile,
}: {
  reducedMotion: boolean
  musicPlaying: boolean
  onPickAudioFile: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const coreStarRef = useRef<THREE.Group>(null)
  const keyRef = useRef<THREE.Group>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const clickTimerRef = useRef<number | null>(null)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)
  const interactiveRef = useRef(false)

  // Procedural geometries
  const baseGeo = useMemo(() => new THREE.CylinderGeometry(0.32, 0.36, 0.16, 16), [])
  const rimGeo = useMemo(() => new THREE.TorusGeometry(0.325, 0.018, 10, 28), [])
  const domeGeo = useMemo(() => new THREE.SphereGeometry(0.28, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), [])
  const spindleGeo = useMemo(() => new THREE.CylinderGeometry(0.014, 0.022, 0.24, 8), [])
  const starArmGeo = useMemo(() => new THREE.OctahedronGeometry(0.085, 0), [])
  const keyStemGeo = useMemo(() => new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), [])
  const keyLoopGeo = useMemo(() => new THREE.TorusGeometry(0.036, 0.01, 8, 16), [])

  const woodMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#241715',
    emissive: '#3b2412',
    emissiveIntensity: 0.18,
    roughness: 0.34,
    metalness: 0.28,
    transparent: true,
    opacity: 0,
  }), [])

  const goldMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#f2d388',
    emissive: '#9c7120',
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.88,
    transparent: true,
    opacity: 0,
  }), [])

  const crystalMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: '#d9ecff',
    emissive: '#5d8dc4',
    emissiveIntensity: 0.18,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  }), [])

  const starMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#fff6d6',
    emissive: '#ffd56e',
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.6,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  }), [])

  // Rising golden melody motes when playing
  const sparkGeo = useMemo(() => {
    const positions = new Float32Array(NOTE_SPARK_COUNT * 3)
    const phases = new Float32Array(NOTE_SPARK_COUNT)
    const random = mulberry32(0x7712c9)
    for (let i = 0; i < NOTE_SPARK_COUNT; i += 1) {
      const ang = random() * Math.PI * 2
      const rad = 0.05 + random() * 0.2
      positions[i * 3] = Math.cos(ang) * rad
      positions[i * 3 + 1] = 0.22
      positions[i * 3 + 2] = Math.sin(ang) * rad
      phases[i] = random()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    return geo
  }, [])

  const sparkMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uActive: { value: 0 },
      uScale: { value: 185 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uActive;
      uniform float uScale;
      attribute float aPhase;
      varying float vAlpha;
      void main() {
        if (uActive < 0.01) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          return;
        }
        float cycle = fract(uTime * 0.32 + aPhase);
        vec3 p = position;
        float spiral = cycle * 3.8 + aPhase * 6.28318;
        p.x += cos(spiral) * (0.08 + cycle * 0.26);
        p.z += sin(spiral) * (0.08 + cycle * 0.26);
        p.y += cycle * 1.35;

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        float fade = sin(cycle * 3.14159265) * uActive;
        gl_PointSize = clamp((0.20 + 0.18 * fade) * uScale / max(1.5, -mvPosition.z), 1.0, 14.0);
        gl_Position = projectionMatrix * mvPosition;
        vAlpha = fade;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        float r = length(gl_PointCoord - vec2(0.5));
        if (r > 0.5) discard;
        float core = exp(-r * r * 24.0);
        float halo = exp(-r * r * 6.5) * 0.45;
        float alpha = (core + halo) * (1.0 - smoothstep(0.36, 0.5, r)) * vAlpha;
        vec3 col = mix(vec3(1.0, 0.82, 0.40), vec3(1.0, 0.99, 0.92), core) * 1.45;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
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
    baseGeo.dispose()
    rimGeo.dispose()
    domeGeo.dispose()
    spindleGeo.dispose()
    starArmGeo.dispose()
    keyStemGeo.dispose()
    keyLoopGeo.dispose()
    sparkGeo.dispose()
    woodMat.dispose()
    goldMat.dispose()
    crystalMat.dispose()
    starMat.dispose()
    sparkMat.dispose()
  }, [
    baseGeo, rimGeo, domeGeo, spindleGeo, starArmGeo, keyStemGeo, keyLoopGeo,
    sparkGeo, woodMat, goldMat, crystalMat, starMat, sparkMat,
  ])

  const activeAmt = useRef(0)

  useFrame(({ clock, gl, size }, delta) => {
    if (!groupRef.current) return
    const dt = Math.min(0.05, delta)
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const reveal = reducedMotion ? 1 : smooth((time - TIMELINE.keepsakeStart) / TIMELINE.keepsakeDuration)
    interactiveRef.current = reveal > 0.35
    groupRef.current.visible = reveal > 0.01
    if (!groupRef.current.visible) return

    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, dt * 9)
    activeAmt.current += ((musicPlaying ? 1 : 0) - activeAmt.current) * Math.min(1, dt * 5)

    const beat = interactionBus.audioBeat
    groupRef.current.position.set(MUSIC_BOX_POS[0], MUSIC_BOX_POS[1] + hoverAmt.current * 0.055, MUSIC_BOX_POS[2])
    groupRef.current.scale.setScalar((0.88 + 0.12 * reveal) * (1 + hoverAmt.current * 0.07))

    woodMat.opacity = reveal
    goldMat.opacity = reveal
    goldMat.emissiveIntensity = 0.45 + hoverAmt.current * 0.7 + activeAmt.current * 0.55 + beat * 0.5
    crystalMat.opacity = 0.24 * reveal
    starMat.opacity = reveal
    starMat.emissiveIntensity = 1.2 + activeAmt.current * 1.1 + hoverAmt.current * 0.7 + beat * 1.3

    if (coreStarRef.current) {
      coreStarRef.current.rotation.y += dt * (0.45 + activeAmt.current * 1.75)
      coreStarRef.current.position.y = 0.24 + Math.sin(time * 2.1) * 0.018
      coreStarRef.current.scale.setScalar(1 + beat * 0.16)
    }
    if (keyRef.current && musicPlaying && !reducedMotion) {
      keyRef.current.rotation.x += dt * 2.1
    }
    if (lightRef.current) {
      lightRef.current.intensity = (0.45 + activeAmt.current * 1.45 + hoverAmt.current * 0.75 + beat * 1.1) * reveal
    }

    sparkMat.uniforms.uTime.value = time
    sparkMat.uniforms.uActive.value = activeAmt.current * reveal
    sparkMat.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
  })

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactiveRef.current) return
    event.stopPropagation()
    interactionBus.notifyUserInteraction()

    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
      onPickAudioFile()
      return
    }

    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null
      soundEngine.toggleMusic().catch(() => {})
    }, 230)
  }

  return (
    <group
      ref={groupRef}
      position={MUSIC_BOX_POS}
      rotation={[0, 0.42, 0]}
      visible={false}
      onClick={handleClick}
      onPointerOver={(event) => {
        if (!interactiveRef.current) return
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      {/* Lacquered wooden music box base & brushed 24K gold bezel */}
      <mesh geometry={baseGeo} material={woodMat} position={[0, 0, 0]} />
      <mesh geometry={rimGeo} material={goldMat} position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]} />
      <mesh geometry={rimGeo} material={goldMat} position={[0, -0.075, 0]} rotation={[Math.PI / 2, 0, 0]} scale={1.08} />

      {/* Inner rotating golden snowstar jewel */}
      <mesh geometry={spindleGeo} material={goldMat} position={[0, 0.16, 0]} />
      <group ref={coreStarRef} position={[0, 0.24, 0]}>
        <mesh geometry={starArmGeo} material={starMat} scale={[1, 1.45, 0.38]} />
        <mesh geometry={starArmGeo} material={starMat} rotation={[0, 0, Math.PI / 3]} scale={[1, 1.45, 0.38]} />
        <mesh geometry={starArmGeo} material={starMat} rotation={[0, 0, -Math.PI / 3]} scale={[1, 1.45, 0.38]} />
      </group>

      {/* Crystalline glass dome */}
      <mesh geometry={domeGeo} material={crystalMat} position={[0, 0.08, 0]} renderOrder={5} />

      {/* Side brass clockwork wind-up key */}
      <group ref={keyRef} position={[0.36, 0, 0]}>
        <mesh geometry={keyStemGeo} material={goldMat} rotation={[0, 0, Math.PI / 2]} />
        <mesh geometry={keyLoopGeo} material={goldMat} position={[0.075, 0.032, 0]} />
        <mesh geometry={keyLoopGeo} material={goldMat} position={[0.075, -0.032, 0]} />
      </group>

      {/* Rising musical stardust notes while playing */}
      <points geometry={sparkGeo} material={sparkMat} renderOrder={6} frustumCulled={false} />
      <pointLight ref={lightRef} color="#ffd479" intensity={0} distance={4.5} decay={2} position={[0, 0.38, 0]} />
    </group>
  )
}
