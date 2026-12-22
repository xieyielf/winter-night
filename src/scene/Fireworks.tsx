import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TIMELINE, mulberry32, smooth } from '../timeline'

const HEADS = 240
const TRAIL = 8
const LIFE = 2.3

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

export default function Fireworks({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <group>
      <Firework position={[-7.6, 5.3, -5]} color="#ffcf7a" seed={9} delay={0} period={3.4} radius={2.7} reducedMotion={reducedMotion} />
      <Firework position={[7.8, 5.7, -5.4]} color="#6aa8ff" seed={6} delay={0.45} period={3.6} radius={2.9} reducedMotion={reducedMotion} />
      <Firework position={[-4.6, 7.4, -8.5]} color="#ff9ac4" seed={14} delay={1.5} period={3.9} radius={2.2} reducedMotion={reducedMotion} />
      <Firework position={[5.4, 7.8, -9]} color="#bfe0ff" seed={21} delay={2.2} period={4.1} radius={2.3} reducedMotion={reducedMotion} />
    </group>
  )
}
