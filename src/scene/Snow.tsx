import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TIMELINE, mulberry32, smooth } from '../timeline'
import { snowCrystalTexture } from '../textures'

type SnowLayerProps = {
  count: number
  seed: number
  /** World-space box the flakes live in: x half-width and z range. */
  xHalfWidth: number
  zRange: [number, number]
  size: [number, number]
  speed: [number, number]
  opacity: number
  texture: THREE.Texture
  reducedMotion: boolean
}

const FALL_RANGE = 22
const FALL_FLOOR = -1.6

/**
 * One layer of crystal sprites. Motion lives entirely in the vertex shader:
 * the buffer never changes, so the flakes fall, drift, spin and wrap for free.
 */
function SnowLayer({ count, seed, xHalfWidth, zRange, size, speed, opacity, texture, reducedMotion }: SnowLayerProps) {
  const geometry = useMemo(() => {
    const random = mulberry32(seed)
    const positions = new Float32Array(count * 3)
    const seeds = new Float32Array(count)
    const sizes = new Float32Array(count)
    const speeds = new Float32Array(count)
    const thresholds = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (random() - 0.5) * 2 * xHalfWidth
      positions[i * 3 + 1] = random() * FALL_RANGE
      positions[i * 3 + 2] = zRange[0] + random() * (zRange[1] - zRange[0])
      seeds[i] = random()
      sizes[i] = size[0] + random() * (size[1] - size[0])
      speeds[i] = speed[0] + random() * (speed[1] - speed[0])
      thresholds[i] = random()
    }
    const result = new THREE.BufferGeometry()
    result.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    result.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    result.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    result.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
    result.setAttribute('aThreshold', new THREE.BufferAttribute(thresholds, 1))
    return result
  }, [count, seed, xHalfWidth, zRange, size, speed])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uScale: { value: 420 },
      uOpacity: { value: opacity },
      uMap: { value: texture },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      uniform float uScale;
      attribute float aSeed;
      attribute float aSize;
      attribute float aSpeed;
      attribute float aThreshold;
      varying float vAlpha;
      varying float vAngle;

      void main() {
        vec3 p = position;
        p.y = mod(p.y - uTime * aSpeed, ${FALL_RANGE.toFixed(1)}) + ${FALL_FLOOR.toFixed(1)};
        p.x += sin(uTime * 0.35 + aSeed * 6.2831) * 0.65;
        p.z += cos(uTime * 0.27 + aSeed * 4.1) * 0.25;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * uScale / max(2.2, -mvPosition.z), 1.5, 52.0);
        gl_Position = projectionMatrix * mvPosition;
        float spin = 0.25 + fract(aSeed * 7.3) * 0.6;
        float direction = fract(aSeed * 3.7) > 0.5 ? 1.0 : -1.0;
        vAngle = aSeed * 6.2831 + uTime * spin * direction;
        // Flakes join the scene one by one, so the snowfall thickens over time.
        vAlpha = smoothstep(aThreshold, aThreshold + 0.12, uReveal);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying float vAlpha;
      varying float vAngle;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float s = sin(vAngle);
        float co = cos(vAngle);
        vec2 uv = vec2(c.x * co - c.y * s, c.x * s + c.y * co) + vec2(0.5);
        float crystal = texture2D(uMap, uv).r;
        float edge = 1.0 - smoothstep(0.42, 0.5, length(c));
        float a = crystal * edge * vAlpha * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(0.95, 0.98, 1.0), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [opacity, texture])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uReveal.value = reducedMotion
      ? 1
      : 0.12 + 0.88 * smooth((clock.elapsedTime - TIMELINE.snowStart) / TIMELINE.snowDuration)
    // Keep the sprites the same share of the frame whatever the resolution.
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 420
  })

  return <points geometry={geometry} material={material} frustumCulled={false} />
}

export default function Snow({ reducedMotion }: { reducedMotion: boolean }) {
  const crystalTexture = useMemo(snowCrystalTexture, [])

  useEffect(() => () => {
    crystalTexture.dispose()
  }, [crystalTexture])

  return (
    <group>
      {/* Near: subtle cinematic out-of-focus snow bokeh drifting widely past the lens. */}
      <SnowLayer count={190} seed={0x51a7} xHalfWidth={16} zRange={[11, 24]} size={[0.28, 0.52]} speed={[0.5, 0.92]} opacity={0.44} texture={crystalTexture} reducedMotion={reducedMotion} />
      {/* Middle: dense winter snowfall sweeping across the full scene around the tree. */}
      <SnowLayer count={1600} seed={0x51a8} xHalfWidth={26} zRange={[-4, 14]} size={[0.16, 0.30]} speed={[0.42, 0.82]} opacity={0.72} texture={crystalTexture} reducedMotion={reducedMotion} />
      {/* Far: expansive fine snow curtain filling the aurora night sky behind the canopy. */}
      <SnowLayer count={4200} seed={0x51a9} xHalfWidth={38} zRange={[-26, 4]} size={[0.09, 0.20]} speed={[0.32, 0.64]} opacity={0.62} texture={crystalTexture} reducedMotion={reducedMotion} />
    </group>
  )
}
