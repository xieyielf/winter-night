import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {
  STILL_TIME,
  TIMELINE,
  TREE_BASE_Y,
  TREE_HEIGHT,
  computeScanState,
  mulberry32,
  smooth,
} from '../timeline'
import type { PaintingIntroAssets } from '../textures'

const APEX_POS = new THREE.Vector3(0, TREE_HEIGHT + 0.36, 0)
const PAINTING_WIDTH = 7.8
const PAINTING_HEIGHT = 10.1
const PAINTING_CENTER_Y = 4.55

function coneRadiusAtY(y: number) {
  const t = THREE.MathUtils.clamp((y - 0.3) / (TREE_HEIGHT - 0.2), 0, 1)
  return 0.35 + 2.65 * Math.pow(1 - t, 1.02)
}

/**
 * Floating cutout hand-painted trees.jpg aligned 1:1 with the 3D fir tree.
 * Draws sequentially (star -> canopy -> trunk -> ornaments) with a golden nib
 * edge, then clips away from top to bottom as the transformation scan wave falls.
 */
function HandDrawnTreePlane({
  assets,
  reducedMotion,
}: {
  assets: PaintingIntroAssets | null
  reducedMotion: boolean
}) {
  const meshRef = useRef<THREE.Mesh>(null)

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null as THREE.Texture | null },
      uRevealMap: { value: null as THREE.Texture | null },
      uDrawProgress: { value: 0 },
      uScanY: { value: 12 },
      uScanActive: { value: 1 },
      uScanBand: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vWorldY;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldY = wp.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform sampler2D uRevealMap;
      uniform float uDrawProgress;
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScanBand;
      uniform float uTime;
      varying vec2 vUv;
      varying float vWorldY;

      void main() {
        // Above the descending scan wave, the 2D painting vanishes as the 3D tree appears
        if (uScanActive > 0.5 && vWorldY > uScanY) discard;

        vec4 paint = texture2D(uMap, vUv);
        if (paint.a < 0.03) discard;

        float rev = texture2D(uRevealMap, vUv).r;
        float drawn = smoothstep(rev - 0.055, rev + 0.005, uDrawProgress);
        if (drawn < 0.01) discard;

        // Warm golden brush-nib highlight tracing the active painting frontier
        float nibDist = (uDrawProgress - rev) / 0.032;
        float nib = exp(-nibDist * nibDist) * smoothstep(0.01, 0.06, uDrawProgress) * (1.0 - smoothstep(0.95, 1.0, uDrawProgress));

        // Subtle starlight pulse on the completed hand-painted tree before arc strike
        float gentleGlow = 1.06 + 0.06 * sin(uTime * 2.2 + vUv.y * 5.0);
        vec3 col = paint.rgb * gentleGlow + vec3(1.15, 0.88, 0.36) * nib * 0.9;

        // Blazing gold-white transformation scan edge right below uScanY
        if (uScanActive > 0.5 && uScanBand > 0.001) {
          float dist = max(0.0, uScanY - vWorldY);
          float band = exp(-dist * 4.5) * uScanBand;
          col += vec3(1.8, 1.48, 0.76) * band;
        }

        gl_FragColor = vec4(col, paint.a * drawn);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  }), [])

  const geometry = useMemo(() => new THREE.PlaneGeometry(PAINTING_WIDTH, PAINTING_HEIGHT), [])

  useEffect(() => {
    material.uniforms.uMap.value = assets?.cutoutTexture ?? null
    material.uniforms.uRevealMap.value = assets?.revealMap ?? null
  }, [assets, material])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock }) => {
    if (!meshRef.current) return
    if (reducedMotion || !assets) {
      meshRef.current.visible = false
      return
    }

    const time = clock.elapsedTime
    const scan = computeScanState(time, reducedMotion)
    const stillVisible = scan.scanActive > 0.5 && scan.scanY > TREE_BASE_Y - 0.15
    meshRef.current.visible = stillVisible
    if (!stillVisible) return

    // Map the 3 draw phases cleanly into uDrawProgress [0 .. 1.06]
    const starP = smooth((time - TIMELINE.starDrawStart) / TIMELINE.starDrawDuration)
    const canopyP = smooth((time - TIMELINE.canopyDrawStart) / TIMELINE.canopyDrawDuration)
    const ornP = smooth((time - TIMELINE.ornamentDrawStart) / TIMELINE.ornamentDrawDuration)
    const drawProgress = starP * 0.18 + canopyP * 0.6 + ornP * 0.28

    material.uniforms.uDrawProgress.value = drawProgress
    material.uniforms.uScanY.value = scan.scanY
    material.uniforms.uScanActive.value = scan.scanActive
    material.uniforms.uScanBand.value = scan.scanBand
    material.uniforms.uTime.value = time
  })

  return <mesh ref={meshRef} geometry={geometry} material={material} position={[0, PAINTING_CENTER_Y, 0.04]} visible={false} />
}

function buildArcCurves() {
  const apex = APEX_POS.clone()
  const left = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.2, 2.6, 2.2),
    new THREE.Vector3(-4.1, 5.8, 1.8),
    new THREE.Vector3(-2.3, 8.4, 0.9),
    apex,
  ])
  const right = new THREE.CatmullRomCurve3([
    new THREE.Vector3(5.4, 3.0, 2.0),
    new THREE.Vector3(4.2, 6.1, 1.5),
    new THREE.Vector3(2.2, 8.5, 0.8),
    apex,
  ])
  const lower = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.5, 0.5, 4.6),
    new THREE.Vector3(-1.9, 4.0, 3.2),
    new THREE.Vector3(-1.2, 7.3, 1.4),
    apex,
  ])
  return [
    { curve: left, stagger: 0.0 },
    { curve: right, stagger: 0.08 },
    { curve: lower, stagger: 0.16 },
  ]
}

/**
 * Three luminous golden meteor arcs sweeping from left, right and below to strike
 * the apex star at 4.65s, triggering a radiant starburst & shockwave ring.
 */
function ArcTrailsAndBurst({ reducedMotion }: { reducedMotion: boolean }) {
  const groupRef = useRef<THREE.Group>(null)
  const flashMeshRef = useRef<THREE.Mesh>(null)
  const ringMeshRef = useRef<THREE.Mesh>(null)
  const burstLightRef = useRef<THREE.PointLight>(null)
  const headRefs = useRef<(THREE.Mesh | null)[]>([null, null, null])
  const camera = useThree((state) => state.camera)

  const arcs = useMemo(() => {
    return buildArcCurves().map(({ curve, stagger }) => {
      const coreGeo = new THREE.TubeGeometry(curve, 120, 0.032, 6, false)
      const haloGeo = new THREE.TubeGeometry(curve, 120, 0.11, 6, false)
      const totalIndices = coreGeo.index ? coreGeo.index.count : 120 * 6 * 6
      const coreMat = new THREE.ShaderMaterial({
        uniforms: { uReveal: { value: 0 }, uFade: { value: 1 } },
        vertexShader: /* glsl */ `
          varying float vProgress;
          void main() {
            vProgress = uv.x;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uReveal;
          uniform float uFade;
          varying float vProgress;
          void main() {
            float edge1 = max(0.03, uReveal);
            float edge0 = max(0.0, edge1 - 0.52);
            float tail = smoothstep(edge0, edge1, vProgress);
            float tip = 1.0 - smoothstep(edge1, edge1 + 0.02, vProgress);
            vec3 col = mix(vec3(1.0, 0.72, 0.24), vec3(1.0, 0.98, 0.88), tail);
            gl_FragColor = vec4(col * 1.9, tail * tip * uFade);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const haloMat = new THREE.MeshBasicMaterial({
        color: '#ffd878',
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      return { curve, stagger, coreGeo, haloGeo, totalIndices, coreMat, haloMat }
    })
  }, [])

  const headGeo = useMemo(() => new THREE.SphereGeometry(0.11, 14, 14), [])
  const headMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#fff9e0',
    transparent: true,
    opacity: 1,
    toneMapped: false,
  }), [])

  const flashGeo = useMemo(() => new THREE.PlaneGeometry(6.2, 6.2), [])
  const flashMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uIntensity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float angle = d > 0.0001 ? atan(p.y, p.x) : 0.0;
        float core = exp(-d * 5.2) * 1.3 + exp(-d * 16.0) * 1.5;
        float crossRay = exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 2.2) + exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 2.2);
        float rays = pow(max(0.0, abs(cos(angle * 6.0))), 8.0) * exp(-d * 2.8) * 0.7;
        float fade = 1.0 - smoothstep(0.65, 1.0, d);
        float a = (core + crossRay * 0.95 + rays) * fade * uIntensity;
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.68) * (1.2 + core * 0.7), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  const ringGeo = useMemo(() => new THREE.RingGeometry(0.75, 1.0, 64), [])
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#ffe8a3',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    arcs.forEach((a) => {
      a.coreGeo.dispose()
      a.haloGeo.dispose()
      a.coreMat.dispose()
      a.haloMat.dispose()
    })
    headGeo.dispose()
    headMat.dispose()
    flashGeo.dispose()
    flashMat.dispose()
    ringGeo.dispose()
    ringMat.dispose()
  }, [arcs, headGeo, headMat, flashGeo, flashMat, ringGeo, ringMat])

  useFrame(({ clock }) => {
    if (!groupRef.current) return
    if (reducedMotion) {
      groupRef.current.visible = false
      return
    }

    const time = clock.elapsedTime
    const active = time >= TIMELINE.arcChargeStart - 0.05 && time <= TIMELINE.transformScanStart + 1.15
    groupRef.current.visible = active
    if (!active) return

    arcs.forEach((arc, index) => {
      const start = TIMELINE.arcChargeStart + arc.stagger
      const dur = Math.max(0.55, TIMELINE.arcChargeDuration - arc.stagger)
      const raw = THREE.MathUtils.clamp((time - start) / dur, 0, 1)
      // Accelerating swoop into the star apex
      const u = Math.pow(raw, 1.45)
      const fadeOut = 1 - smooth((time - (TIMELINE.transformScanStart + 0.05)) / 0.55)

      const drawCount = Math.floor(u * arc.totalIndices)
      arc.coreGeo.setDrawRange(0, drawCount)
      arc.haloGeo.setDrawRange(0, drawCount)
      arc.coreMat.uniforms.uReveal.value = u
      arc.coreMat.uniforms.uFade.value = fadeOut
      arc.haloMat.opacity = 0.24 * fadeOut * (raw > 0 ? 1 : 0)

      const head = headRefs.current[index]
      if (head) {
        const headVis = raw > 0.01 && raw < 0.995
        head.visible = headVis
        if (headVis) head.position.copy(arc.curve.getPointAt(u))
      }
    })

    // Star apex impact starburst & expanding golden ring at 4.65s
    const sinceBurst = time - (TIMELINE.transformScanStart - 0.04)
    const burst = sinceBurst > 0 ? Math.exp(-sinceBurst * 3.1) * smooth(sinceBurst / 0.08) : 0
    flashMat.uniforms.uIntensity.value = burst * 1.45
    if (flashMeshRef.current) {
      flashMeshRef.current.visible = burst > 0.005
      flashMeshRef.current.quaternion.copy(camera.quaternion)
      flashMeshRef.current.scale.setScalar(0.75 + (1 - burst) * 0.65)
    }
    if (ringMeshRef.current) {
      const ringT = THREE.MathUtils.clamp(sinceBurst / 0.72, 0, 1)
      ringMeshRef.current.visible = sinceBurst > 0 && ringT < 1
      ringMeshRef.current.scale.setScalar(0.35 + ringT * 4.4)
      ringMat.opacity = (1 - ringT) * (1 - ringT) * 0.85
    }
    if (burstLightRef.current) {
      burstLightRef.current.intensity = burst * 14
    }
  })

  return (
    <group ref={groupRef} visible={false}>
      {arcs.map((arc, index) => (
        <group key={index}>
          <mesh geometry={arc.haloGeo} material={arc.haloMat} />
          <mesh geometry={arc.coreGeo} material={arc.coreMat} />
          <mesh
            ref={(el) => { headRefs.current[index] = el }}
            geometry={headGeo}
            material={headMat}
            visible={false}
          />
        </group>
      ))}
      <mesh ref={flashMeshRef} geometry={flashGeo} material={flashMat} position={[APEX_POS.x, APEX_POS.y, 0.16]} visible={false} />
      <mesh ref={ringMeshRef} geometry={ringGeo} material={ringMat} position={[APEX_POS.x, APEX_POS.y, 0]} rotation={[Math.PI / 2, 0, 0]} visible={false} />
      <pointLight ref={burstLightRef} position={[APEX_POS.x, APEX_POS.y, 0.4]} color="#ffe291" intensity={0} distance={14} decay={1.5} />
    </group>
  )
}

/**
 * Horizontal glowing scan wave ring + cascading golden stardust sparks that erupt
 * along the tree's perimeter as uScanY sweeps from top to bottom.
 */
function ScanWaveEffects({ reducedMotion }: { reducedMotion: boolean }) {
  const ringRef = useRef<THREE.Mesh>(null)
  const sparklesRef = useRef<THREE.Points>(null)

  const ringGeo = useMemo(() => new THREE.PlaneGeometry(2.6, 2.6), [])
  const ringMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uBand: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBand;
      varying vec2 vUv;
      void main() {
        float d = length((vUv - 0.5) * 2.0);
        float ring = exp(-pow((d - 0.72) * 8.5, 2.0)) * 0.95;
        float fill = exp(-d * 2.6) * 0.25;
        float fade = 1.0 - smoothstep(0.84, 1.0, d);
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.66) * 1.45, (ring + fill) * fade * uBand);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  const sparkleGeo = useMemo(() => {
    const count = 2400
    const random = mulberry32(0x5ca901)
    const positions = new Float32Array(count * 3)
    const dirs = new Float32Array(count * 3)
    const triggerY = new Float32Array(count)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)

    for (let i = 0; i < count; i += 1) {
      const y = TREE_BASE_Y + random() * (TREE_HEIGHT + 0.6)
      const r = coneRadiusAtY(y) * (0.72 + random() * 0.36)
      const angle = random() * Math.PI * 2
      positions[i * 3] = Math.cos(angle) * r
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = Math.sin(angle) * r

      dirs[i * 3] = Math.cos(angle) * (0.45 + random() * 1.1)
      dirs[i * 3 + 1] = (random() - 0.32) * 0.85
      dirs[i * 3 + 2] = Math.sin(angle) * (0.45 + random() * 1.1)

      triggerY[i] = y
      sizes[i] = 0.09 + Math.pow(random(), 1.6) * 0.19
      phases[i] = random() * Math.PI * 2
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aDir', new THREE.BufferAttribute(dirs, 3))
    geo.setAttribute('aTriggerY', new THREE.BufferAttribute(triggerY, 1))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    return geo
  }, [])

  const sparkleMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uScanY: { value: 12 }, uTime: { value: 0 }, uScale: { value: 260 }, uActive: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uScanY;
      uniform float uTime;
      uniform float uScale;
      uniform float uActive;
      attribute vec3 aDir;
      attribute float aTriggerY;
      attribute float aSize;
      attribute float aPhase;
      varying float vAlpha;

      void main() {
        float passed = aTriggerY - uScanY;
        if (uActive < 0.5 || passed <= 0.0 || passed > 3.8) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          return;
        }

        float life = passed / 3.8;
        vec3 p = position + aDir * (life * 1.25);
        p.y -= life * life * 0.55;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(aSize * (uScale / -mvPosition.z) * (1.25 - 0.65 * life), 1.0, 20.0);
        gl_Position = projectionMatrix * mvPosition;
        float twinkle = 0.6 + 0.4 * sin(uTime * 6.0 + aPhase);
        vAlpha = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.32, 1.0, life)) * twinkle;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - vec2(0.5));
        float glow = exp(-r * 8.0);
        float a = glow * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(1.0, 0.91, 0.62) * (1.2 + glow), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    ringGeo.dispose()
    ringMat.dispose()
    sparkleGeo.dispose()
    sparkleMat.dispose()
  }, [ringGeo, ringMat, sparkleGeo, sparkleMat])

  useFrame(({ clock, gl, size }) => {
    if (reducedMotion) {
      if (ringRef.current) ringRef.current.visible = false
      if (sparklesRef.current) sparklesRef.current.visible = false
      return
    }

    const time = clock.elapsedTime
    const scan = computeScanState(time, reducedMotion)
    const showRing = scan.scanActive > 0.5 && scan.scanBand > 0.01
    if (ringRef.current) {
      ringRef.current.visible = showRing
      if (showRing) {
        const radius = coneRadiusAtY(scan.scanY)
        ringRef.current.position.set(0, scan.scanY, 0)
        ringRef.current.scale.setScalar(radius * 1.38)
      }
    }
    ringMat.uniforms.uBand.value = scan.scanBand

    const showSparkles = time >= TIMELINE.transformScanStart && time <= TIMELINE.transformScanStart + TIMELINE.transformScanDuration + 1.4
    if (sparklesRef.current) sparklesRef.current.visible = showSparkles
    if (showSparkles) {
      sparkleMat.uniforms.uScanY.value = scan.scanY
      sparkleMat.uniforms.uTime.value = time
      sparkleMat.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 165
      sparkleMat.uniforms.uActive.value = 1
    }
  })

  return (
    <group>
      <mesh ref={ringRef} geometry={ringGeo} material={ringMat} rotation={[-Math.PI / 2, 0, 0]} visible={false} />
      <points ref={sparklesRef} geometry={sparkleGeo} material={sparkleMat} frustumCulled={false} visible={false} />
    </group>
  )
}

/**
 * Optional petite gold-framed keepsake painting resting at the right edge of the
 * tree skirt once the realistic 3D tree stands revealed; click to inspect cleaned trees.jpg.
 */
function KeepsakeCard({
  assets,
  reducedMotion,
  onInspectPainting,
}: {
  assets: PaintingIntroAssets | null
  reducedMotion: boolean
  onInspectPainting: () => void
}) {
  const groupRef = useRef<THREE.Group>(null)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)
  const interactiveRef = useRef(false)

  const miniSize = 0.64
  const half = miniSize / 2 + 0.016

  const frameMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#efd18a',
    emissive: '#8f6922',
    emissiveIntensity: 0.42,
    metalness: 0.85,
    roughness: 0.24,
    transparent: true,
    opacity: 0,
  }), [])

  const paintingMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.28,
    roughness: 0.48,
    metalness: 0.05,
    transparent: true,
    opacity: 0,
  }), [])

  const backMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#1b1612',
    roughness: 0.78,
    metalness: 0.2,
    transparent: true,
    opacity: 0,
  }), [])

  const planeGeo = useMemo(() => new THREE.PlaneGeometry(miniSize, miniSize), [])
  const backGeo = useMemo(() => new THREE.BoxGeometry(miniSize + 0.03, miniSize + 0.03, 0.024), [])
  const barHGeo = useMemo(() => new RoundedBoxGeometry(miniSize + 0.06, 0.032, 0.034, 2, 0.008), [])
  const barVGeo = useMemo(() => new RoundedBoxGeometry(0.032, miniSize + 0.06, 0.034, 2, 0.008), [])
  const strutGeo = useMemo(() => new THREE.BoxGeometry(0.06, 0.44, 0.022), [])

  useEffect(() => {
    paintingMat.map = assets?.cardTexture ?? null
    paintingMat.emissiveMap = assets?.cardTexture ?? null
    paintingMat.needsUpdate = true
  }, [assets, paintingMat])

  useEffect(() => {
    if (!hovered) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered])

  useEffect(() => () => {
    frameMat.dispose()
    paintingMat.dispose()
    backMat.dispose()
    planeGeo.dispose()
    backGeo.dispose()
    barHGeo.dispose()
    barVGeo.dispose()
    strutGeo.dispose()
  }, [frameMat, paintingMat, backMat, planeGeo, backGeo, barHGeo, barVGeo, strutGeo])

  useFrame(({ clock }, delta) => {
    if (!groupRef.current) return
    if (!assets) {
      groupRef.current.visible = false
      return
    }

    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const reveal = reducedMotion ? 1 : smooth((time - TIMELINE.keepsakeStart) / TIMELINE.keepsakeDuration)
    interactiveRef.current = reveal > 0.35
    groupRef.current.visible = reveal > 0.01
    if (!groupRef.current.visible) return

    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, delta * 9)
    const baseY = TREE_BASE_Y + 0.34
    groupRef.current.position.set(2.75, baseY + hoverAmt.current * 0.06, 1.75)
    groupRef.current.scale.setScalar((0.88 + 0.12 * reveal) * (1 + hoverAmt.current * 0.06))

    frameMat.opacity = reveal
    frameMat.emissiveIntensity = 0.42 + hoverAmt.current * 0.95
    paintingMat.opacity = reveal
    paintingMat.emissiveIntensity = 0.28 + hoverAmt.current * 0.28
    backMat.opacity = reveal
  })

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactiveRef.current) return
    event.stopPropagation()
    onInspectPainting()
  }

  return (
    <group
      ref={groupRef}
      position={[2.75, TREE_BASE_Y + 0.34, 1.75]}
      rotation={[-0.16, -0.45, 0]}
      visible={false}
      onClick={handleClick}
      onPointerOver={(event) => {
        if (!interactiveRef.current) return
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
    >
      <mesh geometry={backGeo} material={backMat} position={[0, 0, -0.01]} />
      <mesh geometry={planeGeo} material={paintingMat} position={[0, 0, 0.008]} />
      <mesh geometry={barHGeo} material={frameMat} position={[0, half, 0.004]} />
      <mesh geometry={barHGeo} material={frameMat} position={[0, -half, 0.004]} />
      <mesh geometry={barVGeo} material={frameMat} position={[-half, 0, 0.004]} />
      <mesh geometry={barVGeo} material={frameMat} position={[half, 0, 0.004]} />
      <mesh geometry={strutGeo} material={backMat} position={[0, -0.08, -0.14]} rotation={[0.45, 0, 0]} />
    </group>
  )
}

export default function PaintingIntro({
  reducedMotion,
  paintingAssets,
  onInspectPainting,
}: {
  reducedMotion: boolean
  paintingAssets: PaintingIntroAssets | null
  onInspectPainting: () => void
}) {
  return (
    <group>
      <HandDrawnTreePlane assets={paintingAssets} reducedMotion={reducedMotion} />
      <ArcTrailsAndBurst reducedMotion={reducedMotion} />
      <ScanWaveEffects reducedMotion={reducedMotion} />
      <KeepsakeCard
        assets={paintingAssets}
        reducedMotion={reducedMotion}
        onInspectPainting={onInspectPainting}
      />
    </group>
  )
}
