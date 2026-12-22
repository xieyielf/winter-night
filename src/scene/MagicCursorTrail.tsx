import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { interactionBus, type TrailPointRequest } from '../interaction/interactionBus'

const MAX_TRAIL_PARTICLES = 420

const COLOR_MAP: Record<NonNullable<TrailPointRequest['color']>, THREE.Color> = {
  gold: new THREE.Color('#ffe08c'),
  ice: new THREE.Color('#bfe8ff'),
  rose: new THREE.Color('#ffd0dc'),
}

/**
 * Pooled GPU stardust trail emitted wherever the pointer glides across the fir canopy,
 * places ornaments, or paints custom meteors in the night sky.
 */
export default function MagicCursorTrail({ reducedMotion }: { reducedMotion: boolean }) {
  const cursorRef = useRef(0)

  const { geometry, posAttr, velAttr, birthAttr, sizeAttr, colAttr } = useMemo(() => {
    const positions = new Float32Array(MAX_TRAIL_PARTICLES * 3)
    const velocities = new Float32Array(MAX_TRAIL_PARTICLES * 3)
    const births = new Float32Array(MAX_TRAIL_PARTICLES).fill(-100)
    const sizes = new Float32Array(MAX_TRAIL_PARTICLES).fill(0.24)
    const colors = new Float32Array(MAX_TRAIL_PARTICLES * 3)

    const pAttr = new THREE.BufferAttribute(positions, 3)
    const vAttr = new THREE.BufferAttribute(velocities, 3)
    const bAttr = new THREE.BufferAttribute(births, 1)
    const sAttr = new THREE.BufferAttribute(sizes, 1)
    const cAttr = new THREE.BufferAttribute(colors, 3)

    pAttr.setUsage(THREE.DynamicDrawUsage)
    vAttr.setUsage(THREE.DynamicDrawUsage)
    bAttr.setUsage(THREE.DynamicDrawUsage)
    sAttr.setUsage(THREE.DynamicDrawUsage)
    cAttr.setUsage(THREE.DynamicDrawUsage)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', pAttr)
    geo.setAttribute('aVel', vAttr)
    geo.setAttribute('aBirth', bAttr)
    geo.setAttribute('aSize', sAttr)
    geo.setAttribute('aColor', cAttr)

    return {
      geometry: geo,
      posAttr: pAttr,
      velAttr: vAttr,
      birthAttr: bAttr,
      sizeAttr: sAttr,
      colAttr: cAttr,
    }
  }, [])

  const clockRef = useRef(0)

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 185 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;

      attribute vec3 aVel;
      attribute float aBirth;
      attribute float aSize;
      attribute vec3 aColor;

      varying vec3 vColor;
      varying float vLife;

      void main() {
        float age = uTime - aBirth;
        if (age < 0.0 || age > 1.45) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vColor = vec3(0.0);
          vLife = 0.0;
          return;
        }

        float t = age / 1.45;
        vec3 p = position + aVel * age;
        p.y -= 0.24 * age * age;
        p.x += sin(age * 6.0 + aBirth * 11.0) * 0.05 * t;

        vec4 mvPosition = viewMatrix * modelMatrix * vec4(p, 1.0);
        float distScale = uScale / max(1.5, -mvPosition.z);
        float fade = sin(t * 3.14159265) * (1.0 - t * 0.35);

        gl_PointSize = clamp(aSize * distScale * (0.65 + 0.55 * fade), 1.0, 20.0);
        gl_Position = projectionMatrix * mvPosition;

        vColor = aColor;
        vLife = fade;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vLife;

      void main() {
        if (vLife < 0.01) discard;
        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p);
        if (r > 0.5) discard;

        float core = exp(-r * r * 26.0);
        float halo = exp(-r * r * 6.5) * 0.45;
        float star = max(
          exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 5.2),
          exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 5.2)
        ) * 0.55;
        float edge = 1.0 - smoothstep(0.36, 0.5, r);
        float alpha = (core + halo + star) * edge * vLife * 0.92;
        if (alpha < 0.005) discard;

        vec3 col = mix(vColor, vec3(1.0, 0.99, 0.95), core * 0.72) * (1.2 + core * 0.65);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  useEffect(() => {
    const unsub = interactionBus.onTrailPoint((pt) => {
      if (reducedMotion) return
      const now = clockRef.current
      const col = COLOR_MAP[pt.color ?? 'gold']
      // Spawn 3 tiny motes per emission for lush stardust shimmer
      for (let k = 0; k < 3; k += 1) {
        const idx = cursorRef.current
        cursorRef.current = (idx + 1) % MAX_TRAIL_PARTICLES
        const i3 = idx * 3
        const jitter = 0.14
        posAttr.array[i3] = pt.x + (Math.random() - 0.5) * jitter
        posAttr.array[i3 + 1] = pt.y + (Math.random() - 0.5) * jitter
        posAttr.array[i3 + 2] = pt.z + (Math.random() - 0.5) * jitter

        const ang = Math.random() * Math.PI * 2
        const spd = 0.12 + Math.random() * 0.28
        velAttr.array[i3] = Math.cos(ang) * spd
        velAttr.array[i3 + 1] = 0.12 + Math.random() * 0.34
        velAttr.array[i3 + 2] = Math.sin(ang) * spd

        birthAttr.array[idx] = now + k * 0.012
        sizeAttr.array[idx] = 0.22 + Math.random() * 0.24

        colAttr.array[i3] = col.r
        colAttr.array[i3 + 1] = col.g
        colAttr.array[i3 + 2] = col.b
      }
      posAttr.needsUpdate = true
      velAttr.needsUpdate = true
      birthAttr.needsUpdate = true
      sizeAttr.needsUpdate = true
      colAttr.needsUpdate = true
    })
    return unsub
  }, [reducedMotion, posAttr, velAttr, birthAttr, sizeAttr, colAttr])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    clockRef.current = clock.elapsedTime
    material.uniforms.uTime.value = clock.elapsedTime
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
  })

  return <points geometry={geometry} material={material} renderOrder={7} frustumCulled={false} />
}
