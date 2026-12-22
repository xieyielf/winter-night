import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { interactionBus, type FireworkRequest } from '../interaction/interactionBus'
import { TIMELINE, mulberry32, smooth } from '../timeline'

const HEADS = 240
const TRAIL = 8
const LIFE = 2.3
const INTERACTIVE_SLOTS = 8
const INTERACTIVE_PALETTE = ['#ffda82', '#6ce8d4', '#78b4ff', '#ff9ec6', '#fff2c4']

/**
 * A shell of sparks on a sphere. Every spark is drawn as a short chain of
 * points, each a little further back along its own path, which reads as a
 * comet tail without any extra geometry.
 */
function Firework({ position, color, seed, delay, period, radius, reducedMotion }: {
  position: [number, number, number]
  color: string
  seed: number
  delay: number
  period: number
  radius: number
  reducedMotion: boolean
}) {
  const geometry = useMemo(() => {
    const random = mulberry32(seed)
    const count = HEADS * TRAIL
    const directions = new Float32Array(count * 3)
    const speeds = new Float32Array(count)
    const trails = new Float32Array(count)
    const sizes = new Float32Array(count)
    for (let i = 0; i < HEADS; i += 1) {
      const u = random() * 2 - 1
      const phi = random() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      const speed = 0.7 + random() * 0.3
      const size = 0.7 + random() * 0.6
      for (let j = 0; j < TRAIL; j += 1) {
        const k = i * TRAIL + j
        directions.set([s * Math.cos(phi), u, s * Math.sin(phi)], k * 3)
        speeds[k] = speed
        trails[k] = j / (TRAIL - 1)
        sizes[k] = size
      }
    }
    const result = new THREE.BufferGeometry()
    result.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    result.setAttribute('aDir', new THREE.BufferAttribute(directions, 3))
    result.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
    result.setAttribute('aTrail', new THREE.BufferAttribute(trails, 1))
    result.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    return result
  }, [seed])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uRadius: { value: radius },
      uScale: { value: 300 },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: /* glsl */ `
      uniform float uProgress;
      uniform float uRadius;
      uniform float uScale;
      attribute vec3 aDir;
      attribute float aSpeed;
      attribute float aTrail;
      attribute float aSize;
      varying float vAlpha;
      varying float vTrail;
      void main() {
        // Fast burst, then the drag of the air takes over.
        float burst = 1.0 - exp(-uProgress * 3.4);
        float head = 1.0 - aTrail;
        float lag = aTrail * 0.3 * (1.0 - uProgress * 0.5);
        vec3 p = aDir * uRadius * aSpeed * burst * (1.0 - lag);
        p.y -= 1.1 * uProgress * uProgress * (1.0 - lag * 0.4);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * (0.55 + 0.45 * head) * uScale / -mvPosition.z, 1.0, 40.0);
        gl_Position = projectionMatrix * mvPosition;
        vAlpha = 0.2 + 0.7 * head * head;
        vTrail = aTrail;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      varying float vTrail;
      void main() {
        float r = length(gl_PointCoord - vec2(0.5));
        float glow = exp(-r * 7.0);
        vec3 color = mix(uColor, vec3(1.0), (1.0 - vTrail) * 0.3);
        gl_FragColor = vec4(color * (1.0 + glow), glow * vAlpha * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [color, radius])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 150
    const since = (reducedMotion ? 0 : clock.elapsedTime) - TIMELINE.fireworkStart - delay
    if (since < 0) {
      material.uniforms.uOpacity.value = 0
      return
    }
    const progress = (since % period) / LIFE
    if (progress > 1) {
      material.uniforms.uOpacity.value = 0
      return
    }
    material.uniforms.uProgress.value = progress
    material.uniforms.uOpacity.value = 1 - smooth((progress - 0.55) / 0.45)
  })

  return <points position={position} geometry={geometry} material={material} frustumCulled={false} />
}

function buildShellGeometry(seed: number, heart: boolean) {
  const random = mulberry32(seed)
  const count = HEADS * TRAIL
  const directions = new Float32Array(count * 3)
  const speeds = new Float32Array(count)
  const trails = new Float32Array(count)
  const sizes = new Float32Array(count)

  for (let i = 0; i < HEADS; i += 1) {
    let dx: number
    let dy: number
    let dz: number
    let speed: number

    if (heart) {
      const u = (i / HEADS) * Math.PI * 2 + (random() - 0.5) * 0.08
      const sinU = Math.sin(u)
      const hx = 16 * sinU * sinU * sinU
      const hy = 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)
      const rim = i % 5 === 0 ? 0.55 + random() * 0.4 : 0.9 + random() * 0.14
      dx = (hx / 16) * rim
      dy = ((hy + 2.5) / 16) * rim
      dz = (random() - 0.5) * 0.24
      speed = 0.85 + random() * 0.18
    } else {
      const u = random() * 2 - 1
      const phi = random() * Math.PI * 2
      const s = Math.sqrt(Math.max(0, 1 - u * u))
      dx = s * Math.cos(phi)
      dy = u
      dz = s * Math.sin(phi)
      speed = 0.7 + random() * 0.3
    }

    const size = 0.75 + random() * 0.6
    for (let j = 0; j < TRAIL; j += 1) {
      const k = i * TRAIL + j
      directions.set([dx, dy, dz], k * 3)
      speeds[k] = speed
      trails[k] = j / (TRAIL - 1)
      sizes[k] = size
    }
  }

  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  result.setAttribute('aDir', new THREE.BufferAttribute(directions, 3))
  result.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
  result.setAttribute('aTrail', new THREE.BufferAttribute(trails, 1))
  result.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  return result
}

type BurstSlotState = {
  active: boolean
  age: number
  isHeart: boolean
  position: THREE.Vector3
  color: THREE.Color
}

/**
 * Pooled user-triggered fireworks spawned anywhere on the night sky with zero GC churn.
 * Supports spherical chrysanthemum shells and every-4th-click golden-rose heart shells,
 * plus 2 transient PointLights that illuminate the frozen lake and canopy tips on burst.
 */
function InteractiveFireworkPool({ reducedMotion }: { reducedMotion: boolean }) {
  const cursorRef = useRef(0)
  const paletteIdxRef = useRef(0)
  const pointsRefs = useRef<(THREE.Points | null)[]>([])
  const flashLight0 = useRef<THREE.PointLight>(null)
  const flashLight1 = useRef<THREE.PointLight>(null)

  const sphereGeo = useMemo(() => buildShellGeometry(901, false), [])
  const heartGeo = useMemo(() => buildShellGeometry(902, true), [])

  const slots = useMemo<BurstSlotState[]>(
    () => Array.from({ length: INTERACTIVE_SLOTS }, () => ({
      active: false,
      age: 99,
      isHeart: false,
      position: new THREE.Vector3(0, 8, -9),
      color: new THREE.Color('#ffda82'),
    })),
    [],
  )

  const materials = useMemo(
    () => Array.from({ length: INTERACTIVE_SLOTS }, () => new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uOpacity: { value: 0 },
        uRadius: { value: 3.15 },
        uScale: { value: 300 },
        uColor: { value: new THREE.Color('#ffda82') },
      },
      vertexShader: /* glsl */ `
        uniform float uProgress;
        uniform float uRadius;
        uniform float uScale;
        attribute vec3 aDir;
        attribute float aSpeed;
        attribute float aTrail;
        attribute float aSize;
        varying float vAlpha;
        varying float vTrail;
        void main() {
          float burst = 1.0 - exp(-uProgress * 3.6);
          float head = 1.0 - aTrail;
          float lag = aTrail * 0.28 * (1.0 - uProgress * 0.45);
          vec3 p = aDir * uRadius * aSpeed * burst * (1.0 - lag);
          p.y -= 1.05 * uProgress * uProgress * (1.0 - lag * 0.4);
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(aSize * (0.60 + 0.48 * head) * uScale / max(1.5, -mvPosition.z), 1.0, 44.0);
          gl_Position = projectionMatrix * mvPosition;
          vAlpha = 0.24 + 0.76 * head * head;
          vTrail = aTrail;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        varying float vTrail;
        void main() {
          float r = length(gl_PointCoord - vec2(0.5));
          if (r > 0.5) discard;
          float glow = exp(-r * 6.8);
          vec3 color = mix(uColor, vec3(1.0, 0.99, 0.95), (1.0 - vTrail) * 0.38);
          gl_FragColor = vec4(color * (1.15 + glow * 1.15), glow * vAlpha * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })),
    [],
  )

  useEffect(() => {
    const unsub = interactionBus.onFirework((req: FireworkRequest) => {
      if (reducedMotion) return
      const idx = cursorRef.current
      cursorRef.current = (idx + 1) % INTERACTIVE_SLOTS
      const slot = slots[idx]
      const isHeart = req.shape === 'heart'
      const chosenHex = req.color ?? (isHeart ? '#ffadca' : INTERACTIVE_PALETTE[paletteIdxRef.current % INTERACTIVE_PALETTE.length])
      paletteIdxRef.current += 1

      slot.active = true
      slot.age = 0
      slot.isHeart = isHeart
      slot.position.set(req.position[0], req.position[1], req.position[2])
      slot.color.set(chosenHex)

      const mat = materials[idx]
      mat.uniforms.uColor.value.copy(slot.color)
      mat.uniforms.uRadius.value = isHeart ? 3.35 : 2.85 + (idx % 3) * 0.35

      const pts = pointsRefs.current[idx]
      if (pts) {
        pts.position.copy(slot.position)
        pts.geometry = isHeart ? heartGeo : sphereGeo
        pts.visible = true
      }
    })
    return unsub
  }, [reducedMotion, slots, materials, heartGeo, sphereGeo])

  useEffect(() => () => {
    sphereGeo.dispose()
    heartGeo.dispose()
    materials.forEach((m) => m.dispose())
  }, [sphereGeo, heartGeo, materials])

  useFrame(({ gl, size }, delta) => {
    const dt = Math.min(0.05, delta)
    const scale = gl.getPixelRatio() * (size.height / 800) * 165
    let brightest0 = 0
    let brightest1 = 0
    let slot0: BurstSlotState | null = null
    let slot1: BurstSlotState | null = null

    for (let i = 0; i < INTERACTIVE_SLOTS; i += 1) {
      const slot = slots[i]
      const mat = materials[i]
      const pts = pointsRefs.current[i]
      mat.uniforms.uScale.value = scale

      if (!slot.active) {
        mat.uniforms.uOpacity.value = 0
        if (pts) pts.visible = false
        continue
      }

      slot.age += dt
      const progress = slot.age / (LIFE * 1.08)
      if (progress >= 1) {
        slot.active = false
        mat.uniforms.uOpacity.value = 0
        if (pts) pts.visible = false
        continue
      }

      mat.uniforms.uProgress.value = progress
      const opacity = 1 - smooth((progress - 0.55) / 0.45)
      mat.uniforms.uOpacity.value = opacity

      const flash = Math.exp(-progress * 5.2) * opacity
      if (flash > brightest0) {
        brightest1 = brightest0
        slot1 = slot0
        brightest0 = flash
        slot0 = slot
      } else if (flash > brightest1) {
        brightest1 = flash
        slot1 = slot
      }
    }

    if (flashLight0.current) {
      if (slot0 && brightest0 > 0.01) {
        flashLight0.current.position.copy(slot0.position)
        flashLight0.current.color.copy(slot0.color)
        flashLight0.current.intensity = brightest0 * 24
      } else {
        flashLight0.current.intensity = 0
      }
    }
    if (flashLight1.current) {
      if (slot1 && brightest1 > 0.01) {
        flashLight1.current.position.copy(slot1.position)
        flashLight1.current.color.copy(slot1.color)
        flashLight1.current.intensity = brightest1 * 20
      } else {
        flashLight1.current.intensity = 0
      }
    }
  })

  return (
    <group>
      {materials.map((mat, i) => (
        <points
          key={i}
          ref={(el) => { pointsRefs.current[i] = el }}
          geometry={sphereGeo}
          material={mat}
          visible={false}
          frustumCulled={false}
        />
      ))}
      <pointLight ref={flashLight0} intensity={0} distance={36} decay={1.6} />
      <pointLight ref={flashLight1} intensity={0} distance={36} decay={1.6} />
    </group>
  )
}

export default function Fireworks({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <group>
      <Firework position={[-7.6, 5.3, -5]} color="#ffcf7a" seed={9} delay={0} period={3.4} radius={2.7} reducedMotion={reducedMotion} />
      <Firework position={[7.8, 5.7, -5.4]} color="#6aa8ff" seed={6} delay={0.45} period={3.6} radius={2.9} reducedMotion={reducedMotion} />
      <Firework position={[-4.6, 7.4, -8.5]} color="#ff9ac4" seed={14} delay={1.5} period={3.9} radius={2.2} reducedMotion={reducedMotion} />
      <Firework position={[5.4, 7.8, -9]} color="#bfe0ff" seed={21} delay={2.2} period={4.1} radius={2.3} reducedMotion={reducedMotion} />
      <InteractiveFireworkPool reducedMotion={reducedMotion} />
    </group>
  )
}
