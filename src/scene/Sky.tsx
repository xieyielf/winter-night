import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { interactionBus } from '../interaction/interactionBus'
import { STILL_TIME, TIMELINE, mulberry32, smooth } from '../timeline'

function Aurora({ colorLow, colorHigh, position, rotation, scale, strength, reducedMotion }: {
  colorLow: string
  colorHigh: string
  position: [number, number, number]
  rotation: [number, number, number]
  scale: [number, number, number]
  strength: number
  reducedMotion: boolean
}) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uStrength: { value: strength },
      uColorLow: { value: new THREE.Color(colorLow) },
      uColorHigh: { value: new THREE.Color(colorHigh) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uv.y * 5.2 + uTime * 0.22 + uv.x * 4.0) * 0.05;
        p.y += sin(uv.x * 7.0 + uTime * 0.16) * 0.02;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      uniform float uStrength;
      uniform vec3 uColorLow;
      uniform vec3 uColorHigh;
      varying vec2 vUv;
      void main() {
        // Vertical rays that drift sideways, the look of a real curtain.
        float rays = 0.55 + 0.45 * sin(vUv.x * 46.0 + sin(vUv.x * 9.0 + uTime * 0.25) * 3.0);
        rays *= 0.6 + 0.4 * sin(vUv.x * 17.0 - uTime * 0.18);
        float veil = 0.5 + 0.5 * sin(vUv.x * 5.0 + uTime * 0.1);
        float vertical = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.5);
        float ends = smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.9, 1.0, vUv.x));
        vec3 color = mix(uColorLow, uColorHigh, smoothstep(0.12, 0.7, vUv.y));
        float alpha = vertical * ends * (0.35 + 0.65 * rays) * (0.6 + 0.4 * veil) * uStrength * uReveal;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [colorLow, colorHigh, strength])

  useEffect(() => () => {
    material.dispose()
  }, [material])

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uReveal.value = reducedMotion
      ? 1
      : 0.16 + 0.84 * smooth((clock.elapsedTime - TIMELINE.auroraStart) / TIMELINE.auroraDuration)
  })

  return (
    <mesh position={position} rotation={rotation} scale={scale} material={material}>
      <planeGeometry args={[1, 1, 64, 20]} />
    </mesh>
  )
}

/** Deep-sky twinkling stars overhead, gently framed above the horizon. */
function Starfield({ reducedMotion }: { reducedMotion: boolean }) {
  const count = 1100
  const geometry = useMemo(() => {
    const random = mulberry32(0x57a2f1)
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const palette = ['#ffffff', '#dceaff', '#b8d4ff', '#fff0d6']
    const colorObjs = palette.map((c) => new THREE.Color(c))

    for (let i = 0; i < count; i += 1) {
      const theta = random() * Math.PI * 2
      const phi = Math.acos(0.08 + random() * 0.92)
      const r = 46 + random() * 24
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.cos(phi) + 1.5
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      colorObjs[Math.floor(random() * colorObjs.length)].toArray(colors, i * 3)
      sizes[i] = 0.55 + Math.pow(random(), 2.2) * 1.45
      phases[i] = random() * Math.PI * 2
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    return geo
  }, [])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uScale, 1.0, 5.0);
        gl_Position = projectionMatrix * mvPosition;
        vColor = aColor;
        vAlpha = 0.35 + 0.5 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase));
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - vec2(0.5));
        float a = (1.0 - smoothstep(0.08, 0.48, r)) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uScale.value = Math.min(2, gl.getPixelRatio()) * 1.35
  })

  return <points geometry={geometry} material={material} frustumCulled={false} />
}

/** Soft cold winter moon aligned with the scene's Moonlight direction. Click to summon a meteor shower. */
function Moon({ reducedMotion }: { reducedMotion: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null)
  const camera = useThree((state) => state.camera)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)
  const pulseAmt = useRef(0)

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uReveal: { value: 0 },
      uGlow: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uReveal;
      uniform float uGlow;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float disc = 1.0 - smoothstep(0.18, 0.205, d);
        // Subtle mare shading on the moon surface
        float maria = sin(p.x * 11.0 + 1.2) * cos(p.y * 9.0 - 0.6) * 0.07;
        vec3 moonCol = vec3(0.92, 0.96, 1.0) * (0.94 + maria);
        float innerHalo = exp(-max(0.0, d - 0.18) * 6.5) * (0.42 + uGlow * 0.35);
        float outerHalo = exp(-d * 2.5) * (0.14 + uGlow * 0.22);
        float fade = 1.0 - smoothstep(0.65, 1.0, d);
        vec3 col = mix(vec3(0.62, 0.78, 1.0), moonCol, disc) * (1.0 + uGlow * 0.24);
        float alpha = (disc * 0.95 + (innerHalo + outerHalo) * fade) * uReveal;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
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
    material.dispose()
  }, [material])

  useFrame(({ clock }, delta) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    material.uniforms.uReveal.value = reducedMotion ? 1 : 0.45 + 0.55 * smooth((time - 0.25) / 2.0)
    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, delta * 8)
    pulseAmt.current *= Math.exp(-Math.min(0.05, delta) * 2.4)
    material.uniforms.uGlow.value = hoverAmt.current * 0.45 + pulseAmt.current
    if (meshRef.current) {
      meshRef.current.quaternion.copy(camera.quaternion)
    }
  })

  const handleMoonClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactionBus.heroReady) return
    event.stopPropagation()
    pulseAmt.current = 1.0
    interactionBus.emitMeteor({ count: 4 })
  }

  return (
    <mesh
      ref={meshRef}
      position={[-13.5, 12.2, -26]}
      material={material}
      onClick={handleMoonClick}
      onPointerOver={(event) => {
        if (!interactionBus.heroReady) return
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <planeGeometry args={[6.4, 6.4]} />
    </mesh>
  )
}

type Peak = { x: number; height: number; spread: number }

/** A silhouette strip: the ridge line is computed once, the shader paints snow on the crest. */
function ridgeGeometry(width: number, peaks: Peak[], seed: number) {
  const segments = 180
  const random = mulberry32(seed)
  const ripples = Array.from({ length: 26 }, () => ({
    x: (random() - 0.5) * width,
    height: 0.12 + random() * 0.3,
    spread: 0.7 + random() * 1.6,
  }))
  const heightAt = (x: number) => {
    let h = 0.22
    for (const peak of peaks) h += peak.height * Math.exp(-((x - peak.x) ** 2) / (2 * peak.spread * peak.spread))
    for (const ripple of ripples) h += ripple.height * Math.exp(-((x - ripple.x) ** 2) / (2 * ripple.spread * ripple.spread))
    return h
  }
  const positions = new Float32Array((segments + 1) * 2 * 3)
  const ridge = new Float32Array((segments + 1) * 2)
  for (let i = 0; i <= segments; i += 1) {
    const x = -width / 2 + (i / segments) * width
    positions.set([x, -1.2, 0, x, heightAt(x), 0], i * 6)
    ridge[i * 2] = 0
    ridge[i * 2 + 1] = 1
  }
  const index: number[] = []
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aRidge', new THREE.BufferAttribute(ridge, 1))
  geometry.setIndex(index)
  return geometry
}

function Ridge({ geometry, position, snow, brightness, dim, reducedMotion }: {
  geometry: THREE.BufferGeometry
  position: [number, number, number]
  snow: number
  brightness: number
  dim: number
  reducedMotion: boolean
}) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uSnow: { value: snow },
      uBrightness: { value: brightness },
      uDim: { value: dim },
      uReveal: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aRidge;
      varying float vRidge;
      varying float vX;
      void main() {
        vRidge = aRidge;
        vX = position.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSnow;
      uniform float uBrightness;
      uniform float uDim;
      uniform float uReveal;
      varying float vRidge;
      varying float vX;
      void main() {
        float crest = smoothstep(0.76, 1.0, vRidge);
        vec3 body = mix(vec3(0.012, 0.024, 0.055), vec3(0.05, 0.1, 0.21), vRidge);
        vec3 color = mix(body, vec3(0.60, 0.76, 1.0), crest * crest * uSnow);
        // The range is darker on the left and catches the moonlight on the right.
        float side = mix(uDim, 1.0, smoothstep(-8.0, 6.0, vX));
        gl_FragColor = vec4(color * side * uBrightness * uReveal, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    toneMapped: false,
  }), [snow, brightness, dim])

  useEffect(() => () => {
    material.dispose()
  }, [material])

  useFrame(({ clock }) => {
    material.uniforms.uReveal.value = reducedMotion
      ? 1
      : 0.35 + 0.65 * smooth((clock.elapsedTime - TIMELINE.auroraStart) / TIMELINE.auroraDuration)
  })

  return <mesh geometry={geometry} position={position} material={material} />
}

/** The thin cold line where the ice meets the sky. */
function HorizonGlow({ reducedMotion }: { reducedMotion: boolean }) {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float line = exp(-pow((vUv.y - 0.18) * 14.0, 2.0));
        float haze = exp(-pow((vUv.y - 0.3) * 3.0, 2.0)) * 0.35;
        gl_FragColor = vec4(vec3(0.35, 0.6, 1.0), (line * 0.85 + haze) * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    material.dispose()
  }, [material])

  useFrame(({ clock }) => {
    material.uniforms.uOpacity.value = reducedMotion
      ? 1
      : 0.45 + 0.55 * smooth((clock.elapsedTime - TIMELINE.auroraStart) / TIMELINE.auroraDuration)
  })

  return (
    <mesh position={[0, 0.35, -9.4]} material={material}>
      <planeGeometry args={[90, 2.6]} />
    </mesh>
  )
}

export default function Sky({ reducedMotion }: { reducedMotion: boolean }) {
  const nearRidge = useMemo(() => ridgeGeometry(52, [
    { x: -13, height: 1.5, spread: 3.6 },
    { x: -7, height: 0.7, spread: 2.4 },
    { x: 8, height: 0.9, spread: 3.0 },
    { x: 13.5, height: 1.2, spread: 3.4 },
  ], 0x5eed01), [])
  const farRidge = useMemo(() => ridgeGeometry(80, [
    { x: -20, height: 2.2, spread: 6 },
    { x: -4, height: 1.4, spread: 5 },
    { x: 18, height: 2.0, spread: 6 },
  ], 0x5eed02), [])

  useEffect(() => () => {
    nearRidge.dispose()
    farRidge.dispose()
  }, [nearRidge, farRidge])

  return (
    <group>
      <Starfield reducedMotion={reducedMotion} />
      <Moon reducedMotion={reducedMotion} />
      <Aurora colorLow="#3dffb0" colorHigh="#8a4dff" position={[-9.5, 6.6, -9]} rotation={[0, 0.34, 0]} scale={[17, 9.5, 1]} strength={0.75} reducedMotion={reducedMotion} />
      <Aurora colorLow="#45e8c8" colorHigh="#9b5cff" position={[10, 7.1, -9.6]} rotation={[0, -0.34, 0]} scale={[18, 10, 1]} strength={0.75} reducedMotion={reducedMotion} />
      <Aurora colorLow="#2f8fe8" colorHigh="#6a3fd8" position={[0, 8.2, -12]} rotation={[0, 0, 0]} scale={[40, 9, 1]} strength={0.36} reducedMotion={reducedMotion} />
      <Ridge geometry={farRidge} position={[0, -0.18, -17]} snow={0.3} brightness={0.3} dim={0.6} reducedMotion={reducedMotion} />
      <Ridge geometry={nearRidge} position={[0, -0.18, -9.8]} snow={0.95} brightness={0.75} dim={0.35} reducedMotion={reducedMotion} />
      <HorizonGlow reducedMotion={reducedMotion} />
    </group>
  )
}
