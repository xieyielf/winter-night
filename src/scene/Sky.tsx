import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { interactionBus } from '../interaction/interactionBus'
import { STILL_TIME, TIMELINE, mulberry32, smooth } from '../timeline'

/**
 * Seamless 360-degree deep Nordic winter night sky dome with velvety zenith-to-horizon
 * atmospheric gradient and whisper-soft high-altitude Milky Way / twilight mist.
 */
function NightSkyDome() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
            mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x),
            f.y
          ),
          mix(
            mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
            mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x),
            f.y
          ),
          f.z
        );
      }

      void main() {
        vec3 d = normalize(vDir);
        float elev = clamp(d.y, -0.2, 1.0);

        // Deep filmic midnight palette: velvety navy zenith -> frosty slate-indigo horizon
        vec3 zenith = vec3(0.012, 0.022, 0.052);
        vec3 midSky = vec3(0.026, 0.052, 0.112);
        vec3 horizon = vec3(0.058, 0.108, 0.195);

        vec3 col = mix(horizon, midSky, smoothstep(-0.02, 0.26, elev));
        col = mix(col, zenith, smoothstep(0.22, 0.78, elev));

        // Gentle atmospheric moonlight glow toward the moon direction (-0.42, 0.39, -0.82)
        vec3 moonDir = normalize(vec3(-13.5, 12.2, -26.0));
        float moonScatter = pow(max(0.0, dot(d, moonDir)), 6.0);
        col += vec3(0.10, 0.16, 0.27) * moonScatter * 0.42;

        // Subtle high-altitude winter nebula / milky mist band
        float band = exp(-pow(d.x * 0.65 - d.y * 0.75 + 0.18, 2.0) * 8.5);
        float mist = noise3(d * 5.2) * 0.65 + noise3(d * 11.4) * 0.35;
        col += vec3(0.07, 0.12, 0.22) * band * mist * smoothstep(0.04, 0.35, elev) * 0.45;

        // Soft warm-silver horizon mist veil where mountains meet the sky
        float horizonVeil = exp(-pow((elev - 0.015) * 10.5, 2.0));
        col += vec3(0.055, 0.098, 0.165) * horizonVeil * 0.62;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    material.dispose()
  }, [material])

  return (
    <mesh material={material} renderOrder={-10}>
      <sphereGeometry args={[96, 48, 32]} />
    </mesh>
  )
}

/**
 * Curved 360-safe Nordic aurora ribbon wrapping gracefully behind the northern alpine horizon.
 * Uses smooth multi-octave fBm curtains in refined muted teal-sapphire tones (no harsh neon stripes).
 */
function AuroraCurtain({
  radius,
  height,
  yOffset,
  thetaStart,
  thetaLength,
  colorLow,
  colorHigh,
  strength,
  phaseOffset,
  reducedMotion,
}: {
  radius: number
  height: number
  yOffset: number
  thetaStart: number
  thetaLength: number
  colorLow: string
  colorHigh: string
  strength: number
  phaseOffset: number
  reducedMotion: boolean
}) {
  const geometry = useMemo(
    () => new THREE.CylinderGeometry(radius * 0.94, radius, height, 112, 20, true, thetaStart, thetaLength),
    [radius, height, thetaStart, thetaLength],
  )

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uReveal: { value: 0 },
      uStrength: { value: strength },
      uPhase: { value: phaseOffset },
      uColorLow: { value: new THREE.Color(colorLow) },
      uColorHigh: { value: new THREE.Color(colorHigh) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Silky slow undulating ribbon wave in radial direction
        float wave = sin(uv.x * 9.5 + uTime * 0.16 + uPhase) * 1.4
          + cos(uv.x * 17.0 - uTime * 0.11 + uv.y * 2.4) * 0.7;
        vec2 horiz = normalize(p.xz + vec2(0.0001));
        p.xz += horiz * wave;
        p.y += sin(uv.x * 6.0 + uTime * 0.14 + uPhase) * 0.55;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uReveal;
      uniform float uStrength;
      uniform float uPhase;
      uniform vec3 uColorLow;
      uniform vec3 uColorHigh;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.55;
        for (int i = 0; i < 4; i++) {
          v += amp * noise(p);
          p *= 2.03;
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        // Organic drifting vertical aurora filaments (smooth fBm, zero harsh sine striping)
        float drift = uTime * 0.045 + uPhase;
        float warp = fbm(vec2(vUv.x * 4.5 + drift, vUv.y * 1.4)) * 0.45;
        float curtain = fbm(vec2(vUv.x * 11.5 - drift * 1.2 + warp, vUv.y * 0.85));
        float fineRays = fbm(vec2(vUv.x * 26.0 + drift * 0.8 + warp * 1.6, vUv.y * 0.45));

        float filaments = smoothstep(0.24, 0.84, curtain * 0.62 + fineRays * 0.48);

        // Soft vertical luminous base fading seamlessly into starry zenith
        float bottomSoft = smoothstep(0.0, 0.24, vUv.y);
        float topFade = pow(max(0.0, 1.0 - vUv.y), 1.85);
        float vertical = bottomSoft * topFade;

        // Taper both horizontal ends completely to 0 so no edges ever appear
        float ends = smoothstep(0.0, 0.20, vUv.x) * (1.0 - smoothstep(0.80, 1.0, vUv.x));

        vec3 col = mix(uColorLow, uColorHigh, smoothstep(0.14, 0.72, vUv.y));
        float alpha = vertical * ends * filaments * uStrength * uReveal;
        if (alpha < 0.003) discard;

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [colorLow, colorHigh, strength, phaseOffset])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uReveal.value = reducedMotion
      ? 1
      : 0.16 + 0.84 * smooth((clock.elapsedTime - TIMELINE.auroraStart) / TIMELINE.auroraDuration)
  })

  return <mesh geometry={geometry} position={[0, yOffset, 0]} material={material} renderOrder={-4} />
}

/** Deep-sky twinkling stars overhead, distributed evenly across the entire 360-degree dome. */
function Starfield({ reducedMotion }: { reducedMotion: boolean }) {
  const count = 1450
  const geometry = useMemo(() => {
    const random = mulberry32(0x57a2f1)
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const palette = ['#ffffff', '#e2eeff', '#c2dafc', '#fff3dc']
    const colorObjs = palette.map((c) => new THREE.Color(c))

    for (let i = 0; i < count; i += 1) {
      const theta = random() * Math.PI * 2
      const phi = Math.acos(0.06 + random() * 0.94)
      const r = 58 + random() * 24
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.cos(phi) + 1.2
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
      colorObjs[Math.floor(random() * colorObjs.length)].toArray(colors, i * 3)
      sizes[i] = 0.55 + Math.pow(random(), 2.6) * 1.65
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
        gl_PointSize = clamp(aSize * uScale, 1.0, 4.6);
        gl_Position = projectionMatrix * mvPosition;
        vColor = aColor;
        vAlpha = 0.28 + 0.58 * pow(0.5 + 0.5 * sin(uTime * 1.25 + aPhase), 1.6);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - vec2(0.5));
        float a = exp(-r * r * 18.0) * (1.0 - smoothstep(0.32, 0.5, r)) * vAlpha;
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
    material.uniforms.uScale.value = Math.min(2, gl.getPixelRatio()) * 1.45
  })

  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={-6} />
}

/**
 * Realistic full winter moon with organic fBm lunar maria, subtle limb darkening,
 * and soft atmospheric silver-blue winter corona. Click to summon a meteor shower.
 */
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

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.1 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float radius = 0.19;
        float disc = 1.0 - smoothstep(radius - 0.012, radius + 0.012, d);

        // Organic spherical projection + multi-octave lunar maria & highland shading
        vec2 sp = p / max(radius, 0.001);
        float z = sqrt(max(0.0, 1.0 - dot(sp, sp)));
        float limb = 0.74 + 0.26 * pow(z, 0.65);
        float maria = fbm(sp * 2.6 + vec2(0.4, -0.3));
        float craters = fbm(sp * 7.5 + vec2(-1.2, 2.4));
        float surface = mix(0.82, 1.04, smoothstep(0.28, 0.72, maria)) * (0.95 + 0.08 * craters);
        vec3 moonCol = vec3(0.95, 0.96, 0.99) * surface * limb;

        // Atmospheric winter moonlight corona
        float innerHalo = exp(-max(0.0, d - radius) * 7.5) * (0.34 + uGlow * 0.32);
        float outerHalo = exp(-d * 3.1) * (0.12 + uGlow * 0.20);
        float fade = 1.0 - smoothstep(0.58, 1.0, d);

        vec3 haloCol = vec3(0.68, 0.80, 0.96);
        vec3 col = mix(haloCol, moonCol, disc) * (1.0 + uGlow * 0.22);
        float alpha = clamp((disc * 0.96 + (innerHalo + outerHalo) * fade) * uReveal, 0.0, 1.0);
        if (alpha < 0.003) discard;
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
      <planeGeometry args={[6.8, 6.8]} />
    </mesh>
  )
}

/**
 * Seamless 360-degree alpine mountain ring surrounding the frozen lake.
 * Eliminates flat cardboard ridge edges and hard horizontal horizon lines from every orbit angle.
 */
function buildMountainRingGeometry(radius: number, maxPeak: number, seed: number) {
  const segments = 240
  const random = mulberry32(seed)
  const harmonics = Array.from({ length: 14 }, (_, idx) => ({
    freq: idx + 2,
    amp: (0.42 / Math.pow(idx + 1, 0.72)) * (0.65 + random() * 0.7),
    phase: random() * Math.PI * 2,
  }))

  const heightAt = (angle: number) => {
    let ridge = 0
    for (const h of harmonics) {
      // Ridged multifractal shaping for authentic crisp alpine peaks
      const wave = 1 - Math.abs(Math.sin(angle * h.freq + h.phase))
      ridge += wave * wave * h.amp
    }
    // Keep front-south (+Z) shoreline lower and northern peaks (-Z, behind tree) grander
    const northBias = 0.65 - 0.35 * Math.sin(angle)
    return 0.45 + ridge * maxPeak * northBias
  }

  const positions = new Float32Array((segments + 1) * 2 * 3)
  const ridgeAttr = new Float32Array((segments + 1) * 2)
  const angleAttr = new Float32Array((segments + 1) * 2)

  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2
    const x = Math.cos(theta) * radius
    const z = Math.sin(theta) * radius
    const topY = heightAt(theta)

    positions.set([x, -1.6, z, x, topY, z], i * 6)
    ridgeAttr[i * 2] = 0
    ridgeAttr[i * 2 + 1] = 1
    angleAttr[i * 2] = theta
    angleAttr[i * 2 + 1] = theta
  }

  const index: number[] = []
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('aRidge', new THREE.BufferAttribute(ridgeAttr, 1))
  geometry.setAttribute('aAngle', new THREE.BufferAttribute(angleAttr, 1))
  geometry.setIndex(index)
  return geometry
}

function MountainRing({
  radius,
  maxPeak,
  seed,
  snowAmount,
  baseTone,
  mistTone,
  reducedMotion,
}: {
  radius: number
  maxPeak: number
  seed: number
  snowAmount: number
  baseTone: string
  mistTone: string
  reducedMotion: boolean
}) {
  const geometry = useMemo(() => buildMountainRingGeometry(radius, maxPeak, seed), [radius, maxPeak, seed])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uSnow: { value: snowAmount },
      uBase: { value: new THREE.Color(baseTone) },
      uMist: { value: new THREE.Color(mistTone) },
      uReveal: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aRidge;
      attribute float aAngle;
      varying float vRidge;
      varying float vAngle;
      varying float vWorldY;
      void main() {
        vRidge = aRidge;
        vAngle = aAngle;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldY = worldPos.y;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSnow;
      uniform vec3 uBase;
      uniform vec3 uMist;
      uniform float uReveal;
      varying float vRidge;
      varying float vAngle;
      varying float vWorldY;

      void main() {
        // Subtle moonlight grazing aligned with the winter moon direction (-13.5, -26.0)
        vec2 radialDir = vec2(cos(vAngle), sin(vAngle));
        vec2 moonHoriz = normalize(vec2(-13.5, -26.0));
        float moonFacing = 0.55 + 0.45 * dot(radialDir, moonHoriz);
        float snowLine = smoothstep(0.68, 0.99, vRidge) * smoothstep(0.9, 3.8, vWorldY);
        vec3 rock = mix(uMist, uBase, smoothstep(0.05, 0.72, vRidge));
        vec3 snow = vec3(0.32, 0.44, 0.62) * moonFacing;
        vec3 col = mix(rock, snow, snowLine * uSnow);
        // Atmospheric base mist where mountains melt smoothly into the frozen lake
        float baseHaze = 1.0 - smoothstep(-0.2, 1.35, vWorldY);
        col = mix(col, uMist * 1.15, baseHaze * 0.52);
        gl_FragColor = vec4(col * uReveal, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    depthWrite: true,
    toneMapped: false,
  }), [snowAmount, baseTone, mistTone])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock }) => {
    material.uniforms.uReveal.value = reducedMotion
      ? 1
      : 0.42 + 0.58 * smooth((clock.elapsedTime - TIMELINE.auroraStart) / TIMELINE.auroraDuration)
  })

  return <mesh geometry={geometry} position={[0, -0.18, 0]} material={material} renderOrder={-3} />
}

export default function Sky({ reducedMotion }: { reducedMotion: boolean }) {
  return (
    <group>
      <NightSkyDome />
      <Starfield reducedMotion={reducedMotion} />
      <Moon reducedMotion={reducedMotion} />

      {/* Graceful curved Nordic aurora veils wrapping behind the northern mountain peaks */}
      <AuroraCurtain
        radius={46}
        height={17}
        yOffset={11.8}
        thetaStart={Math.PI * 0.56}
        thetaLength={Math.PI * 0.88}
        colorLow="#28b89b"
        colorHigh="#3d5eb8"
        strength={0.34}
        phaseOffset={0.4}
        reducedMotion={reducedMotion}
      />
      <AuroraCurtain
        radius={52}
        height={19}
        yOffset={13.5}
        thetaStart={Math.PI * 0.35}
        thetaLength={Math.PI * 1.3}
        colorLow="#3888c8"
        colorHigh="#5c469c"
        strength={0.22}
        phaseOffset={2.6}
        reducedMotion={reducedMotion}
      />

      {/* Two concentric 360-degree alpine mountain silhouettes dissolving smoothly into midnight mist */}
      <MountainRing
        radius={56}
        maxPeak={5.2}
        seed={0x5eed02}
        snowAmount={0.38}
        baseTone="#071022"
        mistTone="#0c1a30"
        reducedMotion={reducedMotion}
      />
      <MountainRing
        radius={42}
        maxPeak={3.3}
        seed={0x5eed01}
        snowAmount={0.58}
        baseTone="#050c1a"
        mistTone="#0a162a"
        reducedMotion={reducedMotion}
      />
    </group>
  )
}
