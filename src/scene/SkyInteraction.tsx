import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { interactionBus, type MeteorRequest } from '../interaction/interactionBus'

const METEOR_SLOTS = 8
const METEOR_POINTS = 56
const METEOR_DURATION = 1.18

type MeteorState = {
  active: boolean
  delay: number
  age: number
  start: THREE.Vector3
  end: THREE.Vector3
}

/**
 * Interactive night sky backdrop + pooled wishing meteor shower renderer:
 * - Short click anywhere in the sky fires a custom firework at that depth.
 * - Shift + Drag paints a custom-direction wishing shooting star without conflicting with OrbitControls.
 * - Clicking the winter Moon summons a 4-meteor wishing shower across the aurora.
 */
export default function SkyInteraction({ reducedMotion }: { reducedMotion: boolean }) {
  const camera = useThree((state) => state.camera)
  const backdropRef = useRef<THREE.Mesh>(null)
  const cursorRef = useRef(0)
  const meteorRefs = useRef<(THREE.Points | null)[]>([])

  const dragRef = useRef<{
    clientX: number
    clientY: number
    downTime: number
    shiftMeteor: boolean
    startPoint: THREE.Vector3
    lastTrailAt: number
  } | null>(null)

  const slots = useMemo<MeteorState[]>(
    () => Array.from({ length: METEOR_SLOTS }, () => ({
      active: false,
      delay: 0,
      age: 99,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
    })),
    [],
  )

  const geometry = useMemo(() => {
    const positions = new Float32Array(METEOR_POINTS * 3)
    const trails = new Float32Array(METEOR_POINTS)
    const sizes = new Float32Array(METEOR_POINTS)
    for (let i = 0; i < METEOR_POINTS; i += 1) {
      const t = i / (METEOR_POINTS - 1)
      trails[i] = t
      sizes[i] = 1.0 - t * 0.72
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aTrail', new THREE.BufferAttribute(trails, 1))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    return geo
  }, [])

  const materials = useMemo(
    () => Array.from({ length: METEOR_SLOTS }, () => new THREE.ShaderMaterial({
      uniforms: {
        uStart: { value: new THREE.Vector3() },
        uEnd: { value: new THREE.Vector3() },
        uProgress: { value: 2 },
        uScale: { value: 220 },
      },
      vertexShader: /* glsl */ `
        uniform vec3 uStart;
        uniform vec3 uEnd;
        uniform float uProgress;
        uniform float uScale;

        attribute float aTrail;
        attribute float aSize;

        varying float vTrail;
        varying float vAlpha;

        void main() {
          if (uProgress < 0.0 || uProgress > 1.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vTrail = 1.0;
            vAlpha = 0.0;
            return;
          }

          float headT = clamp(uProgress * 1.28, 0.0, 1.22);
          float sampleT = headT - aTrail * 0.28;
          if (sampleT < 0.0 || sampleT > 1.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vTrail = aTrail;
            vAlpha = 0.0;
            return;
          }

          vec3 p = mix(uStart, uEnd, sampleT);
          // Slight graceful parabolic sky arc
          p.y += sin(sampleT * 3.14159265) * 0.85;

          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          float headFade = smoothstep(0.0, 0.14, uProgress) * (1.0 - smoothstep(0.68, 1.0, uProgress));
          float tailFade = pow(max(0.0, 1.0 - aTrail), 1.65);

          gl_PointSize = clamp(aSize * (1.1 + 0.65 * tailFade) * uScale / max(2.0, -mvPosition.z), 1.2, 26.0);
          gl_Position = projectionMatrix * mvPosition;

          vTrail = aTrail;
          vAlpha = headFade * tailFade;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vTrail;
        varying float vAlpha;
        void main() {
          if (vAlpha < 0.01) discard;
          float r = length(gl_PointCoord - vec2(0.5));
          if (r > 0.5) discard;
          float core = exp(-r * r * 24.0);
          float halo = exp(-r * r * 5.8) * 0.52;
          float alpha = (core + halo) * (1.0 - smoothstep(0.36, 0.5, r)) * vAlpha;
          vec3 col = mix(vec3(0.70, 0.88, 1.0), vec3(1.0, 0.96, 0.82), clamp(1.0 - vTrail * 1.4, 0.0, 1.0));
          gl_FragColor = vec4(col * (1.45 + core * 0.95), alpha);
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
    const spawnOne = (start: [number, number, number], end: [number, number, number], delay: number) => {
      const idx = cursorRef.current
      cursorRef.current = (idx + 1) % METEOR_SLOTS
      const slot = slots[idx]
      slot.active = true
      slot.delay = delay
      slot.age = 0
      slot.start.set(start[0], start[1], start[2])
      slot.end.set(end[0], end[1], end[2])

      const mat = materials[idx]
      mat.uniforms.uStart.value.copy(slot.start)
      mat.uniforms.uEnd.value.copy(slot.end)
      mat.uniforms.uProgress.value = -0.01

      const pts = meteorRefs.current[idx]
      if (pts) pts.visible = true
    }

    const unsub = interactionBus.onMeteor((req: MeteorRequest) => {
      if (reducedMotion) return
      if (req.start && req.end) {
        spawnOne(req.start, req.end, 0)
        return
      }
      const count = req.count ?? 3
      for (let i = 0; i < count; i += 1) {
        const startX = -15 + Math.random() * 14
        const startY = 11.5 + Math.random() * 4.5
        const startZ = -13 - Math.random() * 6
        const spanX = 11 + Math.random() * 7
        const dropY = 4.2 + Math.random() * 3.2
        spawnOne(
          [startX, startY, startZ],
          [startX + spanX, startY - dropY, startZ + 1.5],
          i * 0.24,
        )
      }
    })
    return unsub
  }, [reducedMotion, slots, materials])

  useEffect(() => {
    const onWindowRelease = () => {
      if (dragRef.current?.shiftMeteor) {
        interactionBus.unlockOrbit()
      }
      dragRef.current = null
    }
    window.addEventListener('pointerup', onWindowRelease)
    window.addEventListener('pointercancel', onWindowRelease)
    return () => {
      window.removeEventListener('pointerup', onWindowRelease)
      window.removeEventListener('pointercancel', onWindowRelease)
    }
  }, [])

  useEffect(() => () => {
    geometry.dispose()
    materials.forEach((m) => m.dispose())
  }, [geometry, materials])

  useFrame(({ gl, size }, delta) => {
    const dt = Math.min(0.05, delta)
    const scale = gl.getPixelRatio() * (size.height / 800) * 210

    // Keep the invisible catch plane facing the camera behind the tree at distance ~11 behind origin
    if (backdropRef.current) {
      const backDir = camera.position.clone().setY(0)
      if (backDir.lengthSq() < 0.001) backDir.set(0, 0, 1)
      backDir.normalize()
      backdropRef.current.position.set(-backDir.x * 10.5, 9.5, -backDir.z * 10.5)
      backdropRef.current.lookAt(camera.position.x, 9.5, camera.position.z)
    }

    for (let i = 0; i < METEOR_SLOTS; i += 1) {
      const slot = slots[i]
      const mat = materials[i]
      const pts = meteorRefs.current[i]
      mat.uniforms.uScale.value = scale
      if (!slot.active) {
        if (pts) pts.visible = false
        continue
      }

      if (slot.delay > 0) {
        slot.delay -= dt
        mat.uniforms.uProgress.value = -0.01
        continue
      }

      slot.age += dt
      const progress = slot.age / METEOR_DURATION
      if (progress >= 1) {
        slot.active = false
        mat.uniforms.uProgress.value = 2
        if (pts) pts.visible = false
        continue
      }
      mat.uniforms.uProgress.value = progress
    }
  })

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!interactionBus.heroReady || event.button !== 0) return
    const shiftMeteor = Boolean(event.shiftKey)
    if (shiftMeteor) {
      event.stopPropagation()
      interactionBus.lockOrbit()
    }
    dragRef.current = {
      clientX: event.clientX,
      clientY: event.clientY,
      downTime: performance.now(),
      shiftMeteor,
      startPoint: event.point.clone(),
      lastTrailAt: 0,
    }
  }

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    const drag = dragRef.current
    if (!drag || !drag.shiftMeteor) return
    event.stopPropagation()
    const now = performance.now()
    if (now - drag.lastTrailAt > 28) {
      drag.lastTrailAt = now
      interactionBus.emitTrailPoint({
        x: event.point.x,
        y: event.point.y,
        z: event.point.z,
        color: 'ice',
      })
    }
  }

  const handlePointerUp = (event: ThreeEvent<PointerEvent>) => {
    const drag = dragRef.current
    if (!drag || !interactionBus.heroReady) return

    const dx = event.clientX - drag.clientX
    const dy = event.clientY - drag.clientY
    const elapsed = performance.now() - drag.downTime
    const wasShiftMeteor = drag.shiftMeteor
    const startPt = drag.startPoint.clone()

    if (wasShiftMeteor) {
      interactionBus.unlockOrbit()
    }
    dragRef.current = null

    if (wasShiftMeteor) {
      event.stopPropagation()
      if (startPt.distanceTo(event.point) > 1.2) {
        interactionBus.emitMeteor({
          start: [startPt.x, Math.max(3.5, startPt.y), startPt.z],
          end: [event.point.x, Math.max(2.2, event.point.y), event.point.z],
        })
      }
      return
    }

    // Short click on open night sky -> instant customized firework
    if (dx * dx + dy * dy <= 36 && elapsed <= 320 && event.point.y > 2.2) {
      event.stopPropagation()
      interactionBus.emitFirework({
        position: [
          THREE.MathUtils.clamp(event.point.x, -16, 16),
          THREE.MathUtils.clamp(event.point.y, 3.6, 15.5),
          event.point.z,
        ],
      })
    }
  }

  return (
    <group>
      <mesh
        ref={backdropRef}
        position={[0, 9.5, -10.5]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <planeGeometry args={[90, 42]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {materials.map((mat, i) => (
        <points
          key={i}
          ref={(el) => { meteorRefs.current[i] = el }}
          geometry={geometry}
          material={mat}
          visible={false}
          renderOrder={6}
          frustumCulled={false}
        />
      ))}
    </group>
  )
}
