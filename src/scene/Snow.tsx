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

const FALL_RANGE = 13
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
        p.x += sin(uTime * 0.35 + aSeed * 6.2831) * 0.45;
        p.z += cos(uTime * 0.27 + aSeed * 4.1) * 0.25;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = min(aSize * uScale / -mvPosition.z, 180.0);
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
      {/* Near: a few big crystals drifting close to the lens. */}
      <SnowLayer count={70} seed={0x51a7} xHalfWidth={8} zRange={[13, 19]} size={[0.55, 1.1]} speed={[0.5, 0.9]} opacity={0.95} texture={crystalTexture} reducedMotion={reducedMotion} />
      {/* Middle: the body of the snowfall around the tree. */}
      <SnowLayer count={420} seed={0x51a8} xHalfWidth={14} zRange={[3, 13]} size={[0.22, 0.45]} speed={[0.4, 0.8]} opacity={0.85} texture={crystalTexture} reducedMotion={reducedMotion} />
      {/* Far: a dense fine curtain behind the tree. */}
      <SnowLayer count={1300} seed={0x51a9} xHalfWidth={22} zRange={[-9, 3]} size={[0.12, 0.26]} speed={[0.3, 0.6]} opacity={0.7} texture={crystalTexture} reducedMotion={reducedMotion} />
    </group>
  )
}
