import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import { soundEngine } from '../audio/soundEngine'
import { interactionBus } from '../interaction/interactionBus'
import {
  SCAN_TOP_Y,
  STILL_TIME,
  TIER_COUNT,
  TIMELINE,
  TREE_BASE_Y,
  TREE_HEIGHT,
  computeScanState,
  mulberry32,
  smooth,
} from '../timeline'

type ScanUniforms = {
  uScanY: { value: number }
  uScanActive: { value: number }
  uScanBand: { value: number }
}

type InteractionUniforms = {
  uPointerPos: { value: THREE.Vector3 }
  uPointerStrength: { value: number }
  uPulseOrigin: { value: THREE.Vector3 }
  uPulseRadius: { value: number }
  uPulseStrength: { value: number }
  uScatter: { value: number }
  uBeat: { value: number }
  uRibbonSurge: { value: number }
}

/** Particle budgets matching docs/reference/tree.mp4 (00:07-00:19) */
const CANOPY_VOLUME_COUNT = 175_000
const CANOPY_FROST_COUNT = 105_000 // Total canopy: 280,000 particles
const RIBBON_COUNT = 18_000
const HEART_COUNT = 3_500
const STARDUST_COUNT = 1_200

const RIBBON_TURNS = 3.5
const RIBBON_Y_START = 0.24
const RIBBON_Y_END = TREE_HEIGHT - 0.42
const RIBBON_ANGLE_OFFSET = Math.PI * 0.98

const HEART_CENTER_Y = TREE_HEIGHT + 0.54

/**
 * Graceful ~1.55 : 1 evergreen fir silhouette (height 8.9 -> base diameter ~5.74, R_max ~2.87).
 * Softly flared plush bottom skirt tapering smoothly into an airy spire.
 */
export function firBoughRadius(tierT: number): number {
  const u = Math.max(0, 1 - tierT)
  const mainTaper = Math.pow(u, 1.07) * 2.48
  const skirtFlare = Math.pow(u, 2.75) * 0.31
  return 0.06 + mainTaper + skirtFlare
}

type BoughDef = {
  angle: number
  yBase: number
  length: number
  droopScale: number
  subTwist: number
}

type TierDef = {
  tierT: number
  tierY: number
  baseRadius: number
  boughs: BoughDef[]
}

/**
 * Deterministic 14-tier organic fir skeleton with staggered phyllotaxis bough heights
 * and sweeping drooping plumes so the silhouette reads as lush feathery pine (never flat rings).
 */
function buildFirSkeleton(): TierDef[] {
  const random = mulberry32(0x74ee14f)
  const tiers: TierDef[] = []
  const tierSpacing = (TREE_HEIGHT - 0.96) / (TIER_COUNT - 1)

  for (let tier = 0; tier < TIER_COUNT; tier += 1) {
    const tierT = tier / (TIER_COUNT - 1)
    const heightCurve = Math.pow(tierT, 0.97)
    const tierY = 0.72 + heightCurve * (TREE_HEIGHT - 1.02)
    const baseRadius = firBoughRadius(tierT)
    const branchCount = Math.max(9, Math.round(20 - tierT * 10))
    const tierTwist = tier * 0.52 + (random() - 0.5) * 0.16

    const boughs: BoughDef[] = []
    for (let b = 0; b < branchCount; b += 1) {
      const jitter = ((random() - 0.5) * 0.38) / branchCount
      // Organic per-bough vertical stagger breaks rigid horizontal stripes while preserving 14 lush tiers
      const yStagger = (random() - 0.5) * tierSpacing * (0.78 - tierT * 0.22)
      const yBase = THREE.MathUtils.clamp(tierY + yStagger, 0.45, TREE_HEIGHT - 0.18)
      const localT = THREE.MathUtils.clamp((yBase - 0.72) / (TREE_HEIGHT - 1.02), 0, 1)
      const localRadius = firBoughRadius(localT)

      boughs.push({
        angle: (b * Math.PI * 2) / branchCount + tierTwist + jitter * Math.PI * 2,
        yBase,
        // Keep max outer bough envelope hugging tightly inside the wrapping spiral ribbon
        length: localRadius * (0.87 + random() * 0.16),
        droopScale: 0.86 + random() * 0.32,
        subTwist: (random() - 0.5) * 0.3,
      })
    }

    tiers.push({ tierT, tierY, baseRadius, boughs })
  }

  return tiers
}

type FirSample = {
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  radialRatio: number
  topBias: number
  tierShadow: number
  tipWeight: number
  tierT: number
  isOuterTip: boolean
}

/**
 * Populates a reusable FirSample without per-particle object allocation.
 * Produces 14 lush overlapping feathered pine tiers, deep forest-pine volumetric interior,
 * sweeping snow-draped boughs, and a soft natural spire tip.
 */
function sampleEvergreenFir(
  tiers: TierDef[],
  random: () => number,
  out: FirSample,
  outerBiased: boolean,
): void {
  const roll = random()

  // ~1.1% soft delicate spire crown seamlessly tapering up to y = 8.84 under the heart
  if (roll < 0.011) {
    const u = random()
    const y = TREE_HEIGHT - 0.62 + Math.pow(u, 0.9) * 0.56
    const spireT = THREE.MathUtils.clamp((y - (TREE_HEIGHT - 0.62)) / 0.56, 0, 1)
    const maxR = (1 - spireT) * 0.26 + 0.025
    const radialFrac = outerBiased ? 0.42 + 0.58 * Math.pow(random(), 0.65) : Math.pow(random(), 0.7)
    const r = maxR * radialFrac
    const angle = random() * Math.PI * 2
    out.x = Math.cos(angle) * r
    out.y = y
    out.z = Math.sin(angle) * r
    out.nx = Math.cos(angle) * 0.78
    out.ny = 0.62
    out.nz = Math.sin(angle) * 0.78
    out.radialRatio = THREE.MathUtils.clamp(0.32 + radialFrac * 0.68, 0, 1)
    out.topBias = 0.42 + spireT * 0.42
    out.tierShadow = 0.52 + radialFrac * 0.38
    out.tipWeight = THREE.MathUtils.clamp(radialFrac * 0.68 + spireT * 0.22, 0, 1)
    out.tierT = 0.95 + spireT * 0.05
    out.isOuterTip = radialFrac > 0.72
    return
  }

  // Area-matched vertical distribution so the wide bottom skirt stays lush & full
  const heightSample = 1 - Math.pow(random(), 0.56)
  const tierIndex = Math.min(TIER_COUNT - 1, Math.floor(heightSample * TIER_COUNT))
  const tier = tiers[tierIndex]
  const tierT = tier.tierT
  const boughRadius = tier.baseRadius

  // Plush deep-rose inner volumetric body fills crevices smoothly between tiers (zero flat slits)
  const coreCutoff = outerBiased ? 0.05 : 0.24
  if (roll < 0.011 + coreCutoff) {
    const angle = random() * Math.PI * 2
    const frac = 0.06 + Math.pow(random(), 0.68) * 0.64
    const r = Math.max(0.03, boughRadius * frac)
    const interTierSpread = 0.56 + (1 - tierT) * 0.34
    const y = Math.max(TREE_BASE_Y + 0.14, tier.tierY + (random() - 0.52) * interTierSpread)
    out.x = Math.cos(angle) * r
    out.y = y
    out.z = Math.sin(angle) * r
    out.nx = Math.cos(angle) * 0.92
    out.ny = 0.24
    out.nz = Math.sin(angle) * 0.92
    out.radialRatio = frac * 0.66
    out.topBias = 0.14 + random() * 0.28
    out.tierShadow = 0.28 + frac * 0.36
    out.tipWeight = 0.0
    out.tierT = tierT
    out.isOuterTip = false
    return
  }

  // Feathered drooping pine boughs with lush weeping lateral sub-fronds
  const bough = tier.boughs[Math.floor(random() * tier.boughs.length)]
  const effectiveLen = bough.length

  const progress = outerBiased
    ? 0.36 + Math.pow(random(), 0.62) * 0.66
    : 0.08 + Math.pow(random(), 0.7) * 0.94

  // Herringbone lateral pine sprigs fanning outward & softly weeping downward
  const isLateralFrond = progress > 0.16 && random() < 0.76
  let angleOffset: number
  let frondDist = 0
  if (isLateralFrond) {
    const side = random() < 0.5 ? -1 : 1
    const fanEnvelope = Math.sin(Math.min(1, progress) * Math.PI * 0.86 + 0.2)
    frondDist = Math.pow(random(), 0.78)
    const maxSpreadRad = (0.18 + 0.32 * fanEnvelope) * (1 - tierT * 0.18)
    angleOffset = side * maxSpreadRad * frondDist + bough.subTwist * 0.14
  } else {
    angleOffset = (random() - 0.5) * 0.14
  }

  const angle = bough.angle + angleOffset
  // Feathery soft needle-spray fuzz at outer branch tips
  const tipFluff = (random() - 0.5) * (0.08 + progress * 0.15) * (1 - tierT * 0.26)
  const r = Math.max(0.04, effectiveLen * progress + tipFluff)

  // Sweeping snow-heavy fir bough droop cascading over the tier below (eliminates flat horizontal stripes)
  const baseDroop = (0.2 + effectiveLen * 0.28) * Math.pow(Math.min(1.04, progress), 1.44) * bough.droopScale
  const frondWeep = frondDist * (0.14 + effectiveLen * 0.05) * (1 - tierT * 0.3)
  const tipCurl = smooth((progress - 0.86) / 0.16) * 0.045 * (1 - tierT * 0.35)

  // Plump, furry, cottony vertical plume profile
  const thickness = (0.22 + (1 - Math.min(1, progress) * 0.38) * 0.22) * (1 - tierT * 0.3)
  const uVert = (random() + random() - 1.0) * 0.82 + (outerBiased ? 0.16 : 0.0)
  const verticalOffset = uVert * thickness

  const rawY = bough.yBase - baseDroop - frondWeep + tipCurl + verticalOffset
  const y = Math.max(TREE_BASE_Y + 0.08 + random() * 0.1, rawY)

  // Normalized top-of-bough factor [0 = deep rose underside, 1 = snow-frosted upper ridge]
  const topBias = THREE.MathUtils.clamp((uVert + 0.82) / 1.64, 0, 1)
  const radialRatio = THREE.MathUtils.clamp(r / Math.max(0.2, boughRadius * 1.04), 0, 1)
  const tipWeight = smooth((progress - 0.62) / 0.38) * (0.5 + 0.5 * topBias)

  // Sculptural 3D pine shadow: undersides & deep inner crevices stay rich berry-rose (#6e2c4b)
  const undersideShade = 0.26 + 0.74 * Math.pow(topBias, 1.05)
  const radialShade = 0.34 + 0.66 * Math.pow(radialRatio, 0.82)
  const tierShadow = THREE.MathUtils.clamp(undersideShade * radialShade, 0.22, 1.0)

  const nx = Math.cos(angle) * (0.7 + 0.24 * radialRatio)
  const nz = Math.sin(angle) * (0.7 + 0.24 * radialRatio)
  const ny = -0.22 + topBias * 0.96
  const nLen = Math.hypot(nx, ny, nz) || 1

  out.x = Math.cos(angle) * r
  out.y = y
  out.z = Math.sin(angle) * r
  out.nx = nx / nLen
  out.ny = ny / nLen
  out.nz = nz / nLen
  out.radialRatio = radialRatio
  out.topBias = topBias
  out.tierShadow = tierShadow
  out.tipWeight = tipWeight
  out.tierT = tierT
  out.isOuterTip = progress > 0.78 || (progress > 0.64 && topBias > 0.74)
}

/**
 * Canopy Pass 1 (175,000 particles, soft NormalBlending + depthWrite):
 * Pure volumetric evergreen particle body with deep Nordmann pine interior (#14452f / #1d5e43),
 * vibrant spruce mid-plumes (#2d7d56 / #46a372), snow-frosted outer tips (#cce6d6 / #ffffff),
 * and organic 3D self-occlusion so the golden spiral ribbon wraps genuinely around the tree.
 */
function EvergreenFirVolumeLayer({
  skeleton,
  reducedMotion,
  scanUniforms,
  interactionUniforms,
}: {
  skeleton: TierDef[]
  reducedMotion: boolean
  scanUniforms: ScanUniforms
  interactionUniforms: InteractionUniforms
}) {
  const geometry = useMemo(() => {
    const positions = new Float32Array(CANOPY_VOLUME_COUNT * 3)
    const normals = new Float32Array(CANOPY_VOLUME_COUNT * 3)
    const colors = new Float32Array(CANOPY_VOLUME_COUNT * 3)
    const sizes = new Float32Array(CANOPY_VOLUME_COUNT)
    const phases = new Float32Array(CANOPY_VOLUME_COUNT)
    const radialAttr = new Float32Array(CANOPY_VOLUME_COUNT)
    const shadeAttr = new Float32Array(CANOPY_VOLUME_COUNT)
    const frostAttr = new Float32Array(CANOPY_VOLUME_COUNT)

    const random = mulberry32(0x175a0f1)

    // Authentic 3-tier Nordmann fir evergreen + winter snow palette
    const innerPalette = ['#113d29', '#154932', '#1b573d', '#216648'].map((h) => new THREE.Color(h))
    const midPalette = ['#297852', '#338c60', '#419e6e', '#53b07d'].map((h) => new THREE.Color(h))
    const outerPalette = ['#72bd92', '#cde6d7', '#eef7fb'].map((h) => new THREE.Color(h))

    const tmpCol = new THREE.Color()
    const tmpCol2 = new THREE.Color()
    const sample: FirSample = {
      x: 0,
      y: 0,
      z: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      radialRatio: 0,
      topBias: 0,
      tierShadow: 1,
      tipWeight: 0,
      tierT: 0,
      isOuterTip: false,
    }

    for (let i = 0; i < CANOPY_VOLUME_COUNT; i += 1) {
      sampleEvergreenFir(skeleton, random, sample, false)

      const i3 = i * 3
      positions[i3] = sample.x
      positions[i3 + 1] = sample.y
      positions[i3 + 2] = sample.z

      normals[i3] = sample.nx
      normals[i3 + 1] = sample.ny
      normals[i3 + 2] = sample.nz

      // Preserve rich deep-rose core & lush sakura mid-tones; keep snow-white crisp on outer tips
      const lightnessScore = THREE.MathUtils.clamp(
        sample.radialRatio * 0.52 + sample.topBias * 0.30 + sample.tipWeight * 0.24 + (random() - 0.5) * 0.11,
        0,
        1,
      )

      if (lightnessScore < 0.50) {
        const k = lightnessScore / 0.50
        tmpCol.copy(innerPalette[Math.floor(random() * innerPalette.length)])
        tmpCol2.copy(midPalette[0])
        tmpCol.lerp(tmpCol2, k * 0.42)
      } else if (lightnessScore < 0.82) {
        const k = (lightnessScore - 0.50) / 0.32
        tmpCol.copy(midPalette[Math.floor(random() * midPalette.length)])
        tmpCol2.copy(outerPalette[0])
        tmpCol.lerp(tmpCol2, k * 0.45)
      } else {
        const k = (lightnessScore - 0.82) / 0.18
        tmpCol.copy(outerPalette[Math.floor(random() * outerPalette.length)])
        tmpCol2.set('#ffffff')
        tmpCol.lerp(tmpCol2, k * 0.72)
      }

      const microVar = 0.91 + random() * 0.18
      tmpCol.multiplyScalar(microVar)
      colors[i3] = tmpCol.r
      colors[i3 + 1] = tmpCol.g
      colors[i3 + 2] = tmpCol.b

      const isInner = sample.radialRatio < 0.58
      sizes[i] = isInner
        ? 0.48 + Math.pow(random(), 1.25) * 0.4
        : 0.24 + Math.pow(random(), 1.35) * 0.28

      phases[i] = random() * Math.PI * 2
      radialAttr[i] = sample.radialRatio
      shadeAttr[i] = sample.tierShadow
      frostAttr[i] = smooth((sample.tipWeight * 0.72 + sample.topBias * sample.radialRatio * 0.42 - 0.42) / 0.58)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aNormal', new THREE.BufferAttribute(normals, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radialAttr, 1))
    geo.setAttribute('aShade', new THREE.BufferAttribute(shadeAttr, 1))
    geo.setAttribute('aFrost', new THREE.BufferAttribute(frostAttr, 1))
    return geo
  }, [skeleton])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 185 },
      uScanY: scanUniforms.uScanY,
      uScanActive: scanUniforms.uScanActive,
      uScanBand: scanUniforms.uScanBand,
      uPointerPos: interactionUniforms.uPointerPos,
      uPointerStrength: interactionUniforms.uPointerStrength,
      uPulseOrigin: interactionUniforms.uPulseOrigin,
      uPulseRadius: interactionUniforms.uPulseRadius,
      uPulseStrength: interactionUniforms.uPulseStrength,
      uScatter: interactionUniforms.uScatter,
      uBeat: interactionUniforms.uBeat,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uScanY;
      uniform float uScanActive;
      uniform vec3 uPointerPos;
      uniform float uPointerStrength;
      uniform vec3 uPulseOrigin;
      uniform float uPulseRadius;
      uniform float uPulseStrength;
      uniform float uScatter;
      uniform float uBeat;

      attribute vec3 aNormal;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aRadial;
      attribute float aShade;
      attribute float aFrost;

      varying vec3 vColor;
      varying float vWorldY;
      varying float vOpacity;

      const float PI = 3.14159265;
      const float RIBBON_Y_START = ${RIBBON_Y_START.toFixed(3)};
      const float RIBBON_Y_SPAN = ${(RIBBON_Y_END - RIBBON_Y_START).toFixed(3)};
      const float RIBBON_TURNS = ${RIBBON_TURNS.toFixed(2)};
      const float RIBBON_OFFSET = ${RIBBON_ANGLE_OFFSET.toFixed(4)};

      void main() {
        vec3 p = position;
        float sway = (0.18 + aRadial * 0.82) * 0.014;
        p.x += sin(uTime * 0.45 + aPhase * 1.4 + p.y * 0.36) * sway;
        p.z += cos(uTime * 0.38 + aPhase * 1.1 + p.y * 0.36) * sway;

        // Interactive pointer ripple push on fir needles
        float hoverGlow = 0.0;
        if (uPointerStrength > 0.002) {
          vec3 dPtr = p - uPointerPos;
          float dLen = length(dPtr);
          float push = exp(-dLen * dLen * 1.25) * uPointerStrength;
          vec3 pushDir = dPtr / max(dLen, 0.0001);
          p += pushDir * push * (0.20 + aRadial * 0.24);
          hoverGlow = push;
        }

        // Expanding golden click shockwave ripple
        float pulseGlow = 0.0;
        if (uPulseStrength > 0.002) {
          float pDist = length(p - uPulseOrigin);
          float ringDelta = pDist - uPulseRadius;
          float ring = exp(-ringDelta * ringDelta * 3.8) * uPulseStrength;
          vec3 pDir = (p - uPulseOrigin) / max(pDist, 0.0001);
          p += pDir * ring * 0.14;
          pulseGlow = ring;
        }

        // Galaxy vortex scatter on long-press
        if (uScatter > 0.001) {
          float s = uScatter * uScatter * (3.0 - 2.0 * uScatter);
          float swirlAng = s * (2.9 + aRadial * 2.3) + aPhase * 0.25 * s;
          float cs = cos(swirlAng);
          float sn = sin(swirlAng);
          vec2 xz = vec2(p.x * cs - p.z * sn, p.x * sn + p.z * cs);
          float expand = 1.0 + s * (1.35 + aRadial * 1.55);
          p.x = xz.x * expand + cos(aPhase * 3.7) * s * 1.55;
          p.z = xz.y * expand + sin(aPhase * 4.1) * s * 1.55;
          p.y += (sin(aPhase * 2.9 + uTime * 0.55) * 2.1 + (aRadial - 0.35) * 1.8) * s;
        }

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldY = worldPos.y;

        if (uScanActive > 0.5 && worldPos.y < uScanY - 0.16) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vColor = vec3(0.0);
          vOpacity = 0.0;
          return;
        }

        vec4 mvPosition = viewMatrix * worldPos;
        float distScale = uScale / max(1.5, -mvPosition.z);
        gl_PointSize = clamp(aSize * distScale * (1.0 + hoverGlow * 0.14 + pulseGlow * 0.22), 1.1, 17.5);
        gl_Position = projectionMatrix * mvPosition;

        // Soft top-front moonlight key + gentle fill + feathery rim light in world space
        vec3 worldNormal = normalize(mat3(modelMatrix) * aNormal);
        vec3 keyDir = normalize(vec3(-0.34, 0.76, 0.55));
        vec3 fillDir = normalize(vec3(0.55, 0.28, 0.75));
        float keyDiff = max(dot(worldNormal, keyDir), 0.0);
        float fillDiff = max(dot(worldNormal, fillDir), 0.0);

        vec3 viewVec = cameraPosition - worldPos.xyz;
        vec3 viewDir = viewVec / max(length(viewVec), 0.0001);
        float rim = pow(max(0.0, 1.0 - max(dot(worldNormal, viewDir), 0.0)), 2.1);

        // Maintain rich deep-pine shadow pockets inside while outer snowy tips catch winter light
        float lit = (0.34 + 0.54 * keyDiff + 0.24 * fillDiff) * (0.40 + 0.60 * aShade);
        vec3 col = aColor * lit;

        // Subtle warm interior candlelight glow + cool moonlight emerald-frost rim
        float innerWarmth = (1.0 - aRadial * 0.72) * (0.55 + 0.45 * sin(clamp(position.y / 8.9, 0.0, 1.0) * PI));
        col += vec3(0.96, 0.70, 0.28) * innerWarmth * (0.09 + uBeat * 0.07);
        col += vec3(0.52, 0.85, 0.72) * rim * aRadial * 0.16;
        col = mix(col, vec3(0.94, 0.98, 1.0) * (0.64 + 0.36 * keyDiff), aFrost * 0.45);

        // Warm champagne-gold global-illumination bounce onto pine boughs hugging the spiral ribbon
        float rt = clamp((position.y - RIBBON_Y_START) / RIBBON_Y_SPAN, 0.0, 1.0);
        float pAng = atan(position.z, position.x);
        float spiralAng = RIBBON_OFFSET - rt * 2.0 * PI * RIBBON_TURNS;
        float dAng = abs(atan(sin(pAng - spiralAng), cos(pAng - spiralAng)));
        float pitch = RIBBON_Y_SPAN / RIBBON_TURNS;
        float dRibbonY = (dAng / (2.0 * PI)) * pitch;
        float ribbonBounce = exp(-dRibbonY * dRibbonY * 4.2) * smoothstep(0.45, 0.96, aRadial);
        col += vec3(1.0, 0.78, 0.32) * ribbonBounce * (0.24 + uBeat * 0.16);

        // Interactive hover & click wave illumination + galaxy shimmer
        col += vec3(1.0, 0.86, 0.48) * (hoverGlow * 0.36 + pulseGlow * 0.78);
        col += vec3(0.86, 0.94, 1.0) * uScatter * 0.22;

        float breath = 0.94 + 0.06 * sin(uTime * 0.88 + position.y * 0.32 + aPhase * 0.25) + uBeat * 0.05;
        vColor = col * breath;
        vOpacity = mix(0.94, 0.80, aRadial) * (1.0 - uScatter * 0.14);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScanBand;

      varying vec3 vColor;
      varying float vWorldY;
      varying float vOpacity;

      void main() {
        if (uScanActive > 0.5 && vWorldY < uScanY) discard;

        float r = length(gl_PointCoord - vec2(0.5));
        if (r > 0.48) discard;

        float alpha = smoothstep(0.48, 0.14, r) * vOpacity;
        if (alpha < 0.22) discard;

        float centerLift = exp(-r * r * 12.0) * 0.22;
        vec3 col = vColor * (0.9 + centerLift);

        if (uScanActive > 0.5 && uScanBand > 0.001) {
          float sDist = max(0.0, vWorldY - uScanY);
          float sEdge = exp(-sDist * 5.8) * uScanBand;
          col += vec3(1.85, 1.52, 0.92) * sEdge;
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    blending: THREE.NormalBlending,
    toneMapped: true,
  }), [scanUniforms, interactionUniforms])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
  })

  return <points geometry={geometry} material={material} renderOrder={1} frustumCulled={false} />
}

/**
 * Canopy Pass 2 (105,000 particles, AdditiveBlending):
 * Translucent silver-spruce frost mist, crisp snow-white outer needle highlights,
 * and warm twinkling Christmas fairy-light & festive berry glints on outer tips.
 */
function EvergreenFirFrostLayer({
  skeleton,
  reducedMotion,
  scanUniforms,
  interactionUniforms,
}: {
  skeleton: TierDef[]
  reducedMotion: boolean
  scanUniforms: ScanUniforms
  interactionUniforms: InteractionUniforms
}) {
  const geometry = useMemo(() => {
    const positions = new Float32Array(CANOPY_FROST_COUNT * 3)
    const colors = new Float32Array(CANOPY_FROST_COUNT * 3)
    const sizes = new Float32Array(CANOPY_FROST_COUNT)
    const phases = new Float32Array(CANOPY_FROST_COUNT)
    const weights = new Float32Array(CANOPY_FROST_COUNT)
    const sparkles = new Float32Array(CANOPY_FROST_COUNT) // 0 = pine frost mist, 0.5 = snow/fairy pinpoint, 1 = star flare
    const radialAttr = new Float32Array(CANOPY_FROST_COUNT)

    const random = mulberry32(0x105f205)
    const mistySpruce = ['#4ba674', '#6ec492', '#98ddb5', '#cfece0'].map((h) => new THREE.Color(h))
    const frostWhite = ['#eef7ff', '#ffffff', '#fff9eb'].map((h) => new THREE.Color(h))
    const fairyLights = ['#ffe28a', '#ffca52', '#fff4cf', '#ff5c5c', '#ff8547'].map((h) => new THREE.Color(h))
    const tmpCol = new THREE.Color()

    const sample: FirSample = {
      x: 0,
      y: 0,
      z: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      radialRatio: 0,
      topBias: 0,
      tierShadow: 1,
      tipWeight: 0,
      tierT: 0,
      isOuterTip: false,
    }

    for (let i = 0; i < CANOPY_FROST_COUNT; i += 1) {
      sampleEvergreenFir(skeleton, random, sample, true)

      const i3 = i * 3
      const lift = 0.012 + sample.tipWeight * 0.03
      positions[i3] = sample.x + sample.nx * lift
      positions[i3 + 1] = sample.y + sample.ny * lift * 0.65
      positions[i3 + 2] = sample.z + sample.nz * lift

      const isSnowyTip = sample.isOuterTip || (sample.topBias > 0.66 && sample.radialRatio > 0.68)
      const flareRoll = random()
      let sparkleMode = 0.0
      if (isSnowyTip && flareRoll > 0.962) {
        sparkleMode = 1.0 // delicate 4-point fairy/starlight flare on hero outer tips (~3.8%)
      } else if (isSnowyTip && flareRoll > 0.79) {
        sparkleMode = 0.5 // twinkling frosted snow & warm fairy pinpoint (~17%)
      }

      if (sparkleMode > 0.25) {
        // Blend crisp snow crystals with warm golden & berry-red Christmas fairy glints
        if (random() < 0.44) {
          tmpCol.copy(fairyLights[Math.floor(random() * fairyLights.length)])
        } else {
          tmpCol.copy(frostWhite[Math.floor(random() * frostWhite.length)])
        }
      } else if (isSnowyTip && random() < 0.52) {
        tmpCol.copy(frostWhite[Math.floor(random() * frostWhite.length)])
      } else {
        tmpCol.copy(mistySpruce[Math.floor(random() * mistySpruce.length)])
      }
      colors[i3] = tmpCol.r
      colors[i3 + 1] = tmpCol.g
      colors[i3 + 2] = tmpCol.b

      phases[i] = random() * Math.PI * 2
      sparkles[i] = sparkleMode
      radialAttr[i] = sample.radialRatio

      if (sparkleMode > 0.8) {
        sizes[i] = 0.52 + random() * 0.4
        weights[i] = 0.38 + random() * 0.24
      } else if (sparkleMode > 0.25) {
        sizes[i] = 0.20 + random() * 0.2
        weights[i] = 0.24 + random() * 0.2
      } else {
        sizes[i] = 0.22 + Math.pow(random(), 1.6) * 0.32
        // Soft calibrated additive haze preserves deep-rose crevices while letting outer tips frost brightly
        weights[i] = (0.048 + sample.tipWeight * 0.092 + sample.topBias * 0.035) * (0.75 + random() * 0.5)
      }
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 1))
    geo.setAttribute('aSparkle', new THREE.BufferAttribute(sparkles, 1))
    geo.setAttribute('aRadial', new THREE.BufferAttribute(radialAttr, 1))
    return geo
  }, [skeleton])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 185 },
      uScanY: scanUniforms.uScanY,
      uScanActive: scanUniforms.uScanActive,
      uScanBand: scanUniforms.uScanBand,
      uPointerPos: interactionUniforms.uPointerPos,
      uPointerStrength: interactionUniforms.uPointerStrength,
      uPulseOrigin: interactionUniforms.uPulseOrigin,
      uPulseRadius: interactionUniforms.uPulseRadius,
      uPulseStrength: interactionUniforms.uPulseStrength,
      uScatter: interactionUniforms.uScatter,
      uBeat: interactionUniforms.uBeat,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uScanY;
      uniform float uScanActive;
      uniform vec3 uPointerPos;
      uniform float uPointerStrength;
      uniform vec3 uPulseOrigin;
      uniform float uPulseRadius;
      uniform float uPulseStrength;
      uniform float uScatter;
      uniform float uBeat;

      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aWeight;
      attribute float aSparkle;
      attribute float aRadial;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vSparkle;
      varying float vWorldY;

      void main() {
        vec3 p = position;
        float sway = (0.18 + aRadial * 0.82) * 0.014;
        p.x += sin(uTime * 0.45 + aPhase * 1.4 + p.y * 0.36) * sway;
        p.z += cos(uTime * 0.38 + aPhase * 1.1 + p.y * 0.36) * sway;

        float hoverBoost = 0.0;
        if (uPointerStrength > 0.002) {
          vec3 dPtr = p - uPointerPos;
          float dLen = length(dPtr);
          float push = exp(-dLen * dLen * 1.25) * uPointerStrength;
          vec3 pushDir = dPtr / max(dLen, 0.0001);
          p += pushDir * push * (0.24 + aRadial * 0.28);
          hoverBoost = push;
        }

        float pulseBoost = 0.0;
        if (uPulseStrength > 0.002) {
          float pDist = length(p - uPulseOrigin);
          float ringDelta = pDist - uPulseRadius;
          float ring = exp(-ringDelta * ringDelta * 3.6) * uPulseStrength;
          vec3 pDir = (p - uPulseOrigin) / max(pDist, 0.0001);
          p += pDir * ring * 0.18;
          pulseBoost = ring;
        }

        if (uScatter > 0.001) {
          float s = uScatter * uScatter * (3.0 - 2.0 * uScatter);
          float swirlAng = s * (2.9 + aRadial * 2.3) + aPhase * 0.25 * s;
          float cs = cos(swirlAng);
          float sn = sin(swirlAng);
          vec2 xz = vec2(p.x * cs - p.z * sn, p.x * sn + p.z * cs);
          float expand = 1.0 + s * (1.35 + aRadial * 1.55);
          p.x = xz.x * expand + cos(aPhase * 3.7) * s * 1.65;
          p.z = xz.y * expand + sin(aPhase * 4.1) * s * 1.65;
          p.y += (sin(aPhase * 2.9 + uTime * 0.55) * 2.2 + (aRadial - 0.35) * 1.85) * s;
        }

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldY = worldPos.y;

        if (uScanActive > 0.5 && worldPos.y < uScanY - 0.16) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vColor = vec3(0.0);
          vAlpha = 0.0;
          vSparkle = 0.0;
          return;
        }

        vec4 mvPosition = viewMatrix * worldPos;
        float breath = 0.90 + 0.10 * sin(uTime * 0.88 + position.y * 0.34 + aPhase * 0.3);

        float twinkleWave = 0.5 + 0.5 * sin(uTime * (2.1 + aSparkle * 1.8) + aPhase * 2.3);
        float beatAmp = aSparkle > 0.25 ? (1.0 + uBeat * 0.62) : (1.0 + uBeat * 0.18);
        float twinkle = aSparkle > 0.25
          ? (0.20 + 0.80 * pow(twinkleWave, 2.6)) * beatAmp
          : (0.78 + 0.22 * twinkleWave) * beatAmp;

        float distScale = uScale / max(1.5, -mvPosition.z);
        float sizeBoost = (aSparkle > 0.75 ? (0.78 + 0.38 * twinkle) : 1.0)
          * (1.0 + hoverBoost * 0.28 + pulseBoost * 0.42 + uBeat * aSparkle * 0.22);
        gl_PointSize = clamp(aSize * distScale * sizeBoost, 1.0, 26.0);
        gl_Position = projectionMatrix * mvPosition;

        vec3 tint = mix(aColor, vec3(1.0, 0.90, 0.58), clamp(hoverBoost * 0.65 + pulseBoost * 0.85, 0.0, 0.88));
        vColor = tint * (1.0 + hoverBoost * 0.45 + pulseBoost * 0.95 + uScatter * 0.32);
        vAlpha = aWeight * breath * twinkle * (1.0 + hoverBoost * 0.55 + pulseBoost * 0.85);
        vSparkle = aSparkle;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScanBand;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vSparkle;
      varying float vWorldY;

      void main() {
        if (uScanActive > 0.5 && vWorldY < uScanY) discard;

        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p);
        if (r > 0.5) discard;

        float edgeFade = 1.0 - smoothstep(0.36, 0.5, r);
        float softCore = exp(-r * r * 19.0);
        float mistyHalo = exp(-r * r * 5.8) * 0.40;

        float shape = (softCore * 0.72 + mistyHalo) * edgeFade;
        float intensityBoost = 0.92 + softCore * 0.32;

        if (vSparkle > 0.75) {
          float crossRay = max(
            exp(-abs(p.x) * 30.0) * exp(-abs(p.y) * 5.2),
            exp(-abs(p.y) * 30.0) * exp(-abs(p.x) * 5.2)
          );
          shape = (softCore * 0.92 + mistyHalo * 0.62 + crossRay * 0.78) * edgeFade;
          intensityBoost = 1.2 + softCore * 0.82;
        } else if (vSparkle > 0.25) {
          float pin = exp(-r * r * 30.0);
          shape = (pin * 1.05 + mistyHalo * 0.45) * edgeFade;
          intensityBoost = 1.12 + pin * 0.65;
        }

        float alpha = shape * vAlpha;
        if (alpha < 0.004) discard;

        vec3 col = vColor * intensityBoost;

        if (uScanActive > 0.5 && uScanBand > 0.001) {
          float sDist = max(0.0, vWorldY - uScanY);
          float sEdge = exp(-sDist * 5.6) * uScanBand;
          col += vec3(1.9, 1.56, 0.96) * sEdge;
          alpha = clamp(alpha + sEdge * 0.45 * edgeFade, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [scanUniforms, interactionUniforms])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
  })

  return <points geometry={geometry} material={material} renderOrder={2} frustumCulled={false} />
}

/**
 * Luminous Flowing Champagne-Gold Spiral Ribbon (~18,000 particles):
 * Sweeps cleanly outside the outer canopy envelope for 3.5 graceful turns (wide bottom -> narrow spire),
 * with an incandescent warm-white core (#fffbe8), 24K champagne-gold halo (#ffd56b),
 * and flowing golden stardust trailing wake.
 */
function GoldenSpiralRibbon({
  reducedMotion,
  scanUniforms,
  interactionUniforms,
}: {
  reducedMotion: boolean
  scanUniforms: ScanUniforms
  interactionUniforms: InteractionUniforms
}) {
  const geometry = useMemo(() => {
    const positions = new Float32Array(RIBBON_COUNT * 3)
    const tangents = new Float32Array(RIBBON_COUNT * 3)
    const colors = new Float32Array(RIBBON_COUNT * 3)
    const sizes = new Float32Array(RIBBON_COUNT)
    const progressAttr = new Float32Array(RIBBON_COUNT)
    const phases = new Float32Array(RIBBON_COUNT)
    const weights = new Float32Array(RIBBON_COUNT)
    const roles = new Float32Array(RIBBON_COUNT) // 0 = incandescent core, 0.5 = 24K gold aura, 1 = stardust wake

    const random = mulberry32(0x1800ab)
    const coreCols = ['#ffffff', '#fffbe8', '#fff2c2'].map((h) => new THREE.Color(h))
    const edgeCols = ['#ffd56b', '#f5b83d', '#ffe38f'].map((h) => new THREE.Color(h))
    const wakeCols = ['#fff7dc', '#ffd978', '#ffad42'].map((h) => new THREE.Color(h))
    const tmpCol = new THREE.Color()

    const ySpan = RIBBON_Y_END - RIBBON_Y_START

    for (let i = 0; i < RIBBON_COUNT; i += 1) {
      const t = 1 - Math.pow(1 - (i + random()) / RIBBON_COUNT, 0.85)
      const taper = 1 - t * 0.58 // broad silk ribbon near bottom skirt, delicate thread near top spire

      const roleRoll = random()
      let role: number
      if (roleRoll < 0.46) {
        role = 0.0 // tight incandescent white-pink spine
      } else if (roleRoll < 0.80) {
        role = 0.5 // rich neon sakura-pink ribbon aura
      } else {
        role = 1.0 // trailing stardust wake particles shedding gently below & behind
      }

      const angleBase = RIBBON_ANGLE_OFFSET - t * Math.PI * 2 * RIBBON_TURNS
      // Hug closely along the fluffy outer canopy silhouette with zero floating side gap
      const canopyR = firBoughRadius(t)
      const baseR = canopyR * 1.04 + 0.09 + (1 - t) * 0.03
      const baseY = RIBBON_Y_START + t * ySpan

      const g1 = (random() + random() + random() - 1.5) / 1.5
      const g2 = random() + random() - 1.0

      let angle = angleBase
      let r = baseR
      let y = baseY

      if (role < 0.25) {
        // Silky incandescent white-pink core (#fff0f7)
        angle += g1 * 0.04
        r += g2 * 0.048 * taper
        y += g1 * 0.095 * taper
        tmpCol.copy(coreCols[Math.floor(random() * coreCols.length)])
        sizes[i] = (0.28 + random() * 0.22) * (0.72 + 0.28 * taper)
        weights[i] = 0.20 + random() * 0.12
      } else if (role < 0.75) {
        // Vivid neon sakura-pink outer aura (#ff7eb8)
        angle += g1 * 0.075
        r += g2 * 0.11 * taper + 0.02
        y += g1 * 0.24 * taper
        tmpCol.copy(edgeCols[Math.floor(random() * edgeCols.length)])
        sizes[i] = (0.44 + random() * 0.36) * (0.72 + 0.28 * taper)
        weights[i] = 0.088 + random() * 0.068
      } else {
        // Flowing stardust trailing wake
        const lag = Math.pow(random(), 1.32)
        angle += (0.04 + lag * 0.34) * (0.65 + 0.35 * taper)
        r += (0.04 + lag * 0.28) * taper + (random() - 0.5) * 0.08
        y -= (0.05 + lag * 0.42) * taper + (random() - 0.5) * 0.09
        tmpCol.copy(wakeCols[Math.floor(random() * wakeCols.length)])
        sizes[i] = 0.17 + Math.pow(random(), 1.55) * 0.28
        weights[i] = (0.14 + random() * 0.16) * (1 - lag * 0.62)
      }

      const i3 = i * 3
      const cosA = Math.cos(angle)
      const sinA = Math.sin(angle)
      positions[i3] = cosA * r
      positions[i3 + 1] = Math.max(TREE_BASE_Y + 0.15, y)
      positions[i3 + 2] = sinA * r

      const tx = sinA * r * Math.PI * 2 * RIBBON_TURNS
      const ty = ySpan
      const tz = -cosA * r * Math.PI * 2 * RIBBON_TURNS
      const tLen = Math.hypot(tx, ty, tz) || 1
      tangents[i3] = tx / tLen
      tangents[i3 + 1] = ty / tLen
      tangents[i3 + 2] = tz / tLen

      colors[i3] = tmpCol.r
      colors[i3 + 1] = tmpCol.g
      colors[i3 + 2] = tmpCol.b

      progressAttr[i] = t
      phases[i] = random() * Math.PI * 2
      roles[i] = role
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aTangent', new THREE.BufferAttribute(tangents, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progressAttr, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 1))
    geo.setAttribute('aRole', new THREE.BufferAttribute(roles, 1))
    return geo
  }, [])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 185 },
      uScanY: scanUniforms.uScanY,
      uScanActive: scanUniforms.uScanActive,
      uScanBand: scanUniforms.uScanBand,
      uScatter: interactionUniforms.uScatter,
      uBeat: interactionUniforms.uBeat,
      uRibbonSurge: interactionUniforms.uRibbonSurge,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScatter;
      uniform float uBeat;
      uniform float uRibbonSurge;

      attribute vec3 aTangent;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aProgress;
      attribute float aPhase;
      attribute float aWeight;
      attribute float aRole;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRole;
      varying float vWorldY;

      void main() {
        vec3 p = position;

        float flowSpeed = 1.9 + uRibbonSurge * 2.6 + uBeat * 0.9;
        float streamWave = sin(aProgress * 18.0 - uTime * flowSpeed + aPhase * 0.4);
        float tangSlide = aRole > 0.75
          ? (fract(uTime * (0.14 + uRibbonSurge * 0.18) + aPhase * 0.159) - 0.5) * 0.24
          : sin(uTime * 1.3 + aPhase) * 0.025;
        p += aTangent * tangSlide;
        p.y += streamWave * (aRole > 0.75 ? 0.045 : 0.018);

        if (uScatter > 0.001) {
          float s = uScatter * uScatter * (3.0 - 2.0 * uScatter);
          float swirlAng = s * 4.4 + aProgress * 1.6 * s;
          float cs = cos(swirlAng);
          float sn = sin(swirlAng);
          vec2 xz = vec2(p.x * cs - p.z * sn, p.x * sn + p.z * cs);
          float expand = 1.0 + s * 2.25;
          p.x = xz.x * expand;
          p.z = xz.y * expand;
          p.y += sin(aProgress * 6.28318 + aPhase) * s * 1.9;
        }

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldY = worldPos.y;

        if (uScanActive > 0.5 && worldPos.y < uScanY - 0.18) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vColor = vec3(0.0);
          vAlpha = 0.0;
          vRole = aRole;
          return;
        }

        float surge = 0.78 + 0.22 * sin(aProgress * 16.0 - uTime * (2.4 + uRibbonSurge * 2.2) + aPhase * 0.25);
        float wakeTwinkle = aRole > 0.75
          ? (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 3.1 + aPhase * 2.1), 2.0))
          : 1.0;

        float endFade = smoothstep(0.0, 0.04, aProgress) * smoothstep(1.0, 0.94, aProgress);

        vec4 mvPosition = viewMatrix * worldPos;
        float distScale = uScale / max(1.5, -mvPosition.z);
        gl_PointSize = clamp(aSize * distScale * (1.0 + uBeat * 0.22 + uRibbonSurge * 0.28), 1.1, 25.0);
        gl_Position = projectionMatrix * mvPosition;

        vColor = aColor * (1.0 + uBeat * 0.24 + uRibbonSurge * 0.38);
        vAlpha = aWeight * surge * wakeTwinkle * endFade * (1.0 + uBeat * 0.30 + uRibbonSurge * 0.45);
        vRole = aRole;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScanBand;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRole;
      varying float vWorldY;

      void main() {
        if (uScanActive > 0.5 && vWorldY < uScanY) discard;

        float r = length(gl_PointCoord - vec2(0.5));
        if (r > 0.5) discard;

        float edgeFade = 1.0 - smoothstep(0.36, 0.5, r);
        float core = exp(-r * r * 16.5);
        float halo = exp(-r * r * 4.8);

        float shape;
        vec3 col;
        if (vRole < 0.25) {
          shape = (core * 0.94 + halo * 0.38) * edgeFade;
          col = mix(vec3(1.0, 0.80, 0.36), vColor, clamp(core * 1.18, 0.0, 1.0)) * (1.28 + core * 0.55);
        } else if (vRole < 0.75) {
          shape = (core * 0.48 + halo * 0.66) * edgeFade;
          col = vColor * (1.18 + core * 0.30);
        } else {
          shape = (exp(-r * r * 24.0) * 1.05 + halo * 0.34) * edgeFade;
          col = vColor * (1.22 + core * 0.55);
        }

        float alpha = shape * vAlpha;
        if (alpha < 0.004) discard;

        if (uScanActive > 0.5 && uScanBand > 0.001) {
          float sDist = max(0.0, vWorldY - uScanY);
          float sEdge = exp(-sDist * 5.5) * uScanBand;
          col += vec3(1.9, 1.56, 0.94) * sEdge;
          alpha = clamp(alpha + sEdge * 0.5 * edgeFade, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [scanUniforms, interactionUniforms])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
  })

  return <points geometry={geometry} material={material} renderOrder={3} frustumCulled={false} />
}

/**
 * Airy floating pink-white stardust motes drifting lightly around the canopy silhouette,
 * paired with gentle soft rosy fill lights (calibrated to avoid harsh specular hotspots on the ice).
 */
function FloatingStardustAndAuraLights({
  reducedMotion,
  scanUniforms,
}: {
  reducedMotion: boolean
  scanUniforms: ScanUniforms
}) {
  const light0 = useRef<THREE.PointLight>(null)
  const light1 = useRef<THREE.PointLight>(null)
  const light2 = useRef<THREE.PointLight>(null)

  const geometry = useMemo(() => {
    const positions = new Float32Array(STARDUST_COUNT * 3)
    const colors = new Float32Array(STARDUST_COUNT * 3)
    const sizes = new Float32Array(STARDUST_COUNT)
    const phases = new Float32Array(STARDUST_COUNT)
    const flares = new Float32Array(STARDUST_COUNT)

    const random = mulberry32(0x1200d57)
    const palette = ['#ffffff', '#eef6ff', '#fff6dc', '#ffe394', '#ffd066'].map((h) => new THREE.Color(h))

    for (let i = 0; i < STARDUST_COUNT; i += 1) {
      const t = Math.pow(random(), 0.78)
      const y = 0.25 + t * (TREE_HEIGHT + 0.7)
      const canopyR = firBoughRadius(THREE.MathUtils.clamp(t, 0, 1))
      const r = canopyR * (1.08 + Math.pow(random(), 0.9) * 0.68) + 0.18 + random() * 0.45
      const angle = random() * Math.PI * 2

      const i3 = i * 3
      positions[i3] = Math.cos(angle) * r
      positions[i3 + 1] = y + (random() - 0.5) * 0.4
      positions[i3 + 2] = Math.sin(angle) * r

      const col = palette[Math.floor(random() * palette.length)]
      colors[i3] = col.r
      colors[i3 + 1] = col.g
      colors[i3 + 2] = col.b

      const isStar = random() > 0.85
      flares[i] = isStar ? 1.0 : 0.0
      sizes[i] = isStar ? 0.32 + random() * 0.26 : 0.14 + Math.pow(random(), 1.6) * 0.22
      phases[i] = random() * Math.PI * 2
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aFlare', new THREE.BufferAttribute(flares, 1))
    return geo
  }, [])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 185 },
      uScanY: scanUniforms.uScanY,
      uScanActive: scanUniforms.uScanActive,
      uScanBand: scanUniforms.uScanBand,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uScanY;
      uniform float uScanActive;

      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aFlare;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vFlare;
      varying float vWorldY;

      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.48 + aPhase * 1.6) * 0.18;
        p.x += cos(uTime * 0.34 + aPhase * 1.3) * 0.12;
        p.z += sin(uTime * 0.31 + aPhase * 1.9) * 0.12;

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldY = worldPos.y;

        if (uScanActive > 0.5 && worldPos.y < uScanY - 0.18) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vColor = vec3(0.0);
          vAlpha = 0.0;
          vFlare = 0.0;
          return;
        }

        vec4 mvPosition = viewMatrix * worldPos;
        float distScale = uScale / max(1.5, -mvPosition.z);
        gl_PointSize = clamp(aSize * distScale, 1.0, 18.0);
        gl_Position = projectionMatrix * mvPosition;

        float twinkle = 0.30 + 0.70 * pow(0.5 + 0.5 * sin(uTime * 1.9 + aPhase * 2.1), 1.8);
        vColor = aColor;
        vAlpha = twinkle * 0.52;
        vFlare = aFlare;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScanBand;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vFlare;
      varying float vWorldY;

      void main() {
        if (uScanActive > 0.5 && vWorldY < uScanY) discard;

        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p);
        if (r > 0.5) discard;

        float edgeFade = 1.0 - smoothstep(0.35, 0.5, r);
        float core = exp(-r * r * 20.0) * 0.9;
        float halo = exp(-r * r * 5.8) * 0.40;
        float crossRay = max(
          exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 5.2),
          exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 5.2)
        ) * vFlare * 0.65;

        float alpha = (core + halo + crossRay) * edgeFade * vAlpha;
        if (alpha < 0.005) discard;

        vec3 col = vColor * (1.1 + core * 0.5);

        if (uScanActive > 0.5 && uScanBand > 0.001) {
          float sDist = max(0.0, vWorldY - uScanY);
          float sEdge = exp(-sDist * 5.5) * uScanBand;
          col += vec3(1.85, 1.52, 0.92) * sEdge;
          alpha = clamp(alpha + sEdge * 0.4 * edgeFade, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [scanUniforms])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ clock, gl, size }) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const scanY = scanUniforms.uScanY.value
    const active = scanUniforms.uScanActive.value > 0.5

    material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185

    const breath = reducedMotion ? 1 : 0.93 + 0.07 * Math.sin(time * 0.9)
    const musicBoost = 1 + interactionBus.audioBass * 0.45 + interactionBus.pulseStrength * 0.55
    const levelOn = (alt: number) => (active ? smooth((alt - scanY + 0.45) / 0.95) : 1)

    if (light0.current) light0.current.intensity = 2.2 * levelOn(2.0) * breath * musicBoost
    if (light1.current) light1.current.intensity = 1.85 * levelOn(4.6) * breath * musicBoost
    if (light2.current) light2.current.intensity = 1.45 * levelOn(7.0) * breath * musicBoost
  })

  return (
    <group>
      <points geometry={geometry} material={material} renderOrder={4} frustumCulled={false} />
      <pointLight ref={light0} position={[0, 2.0, 0.4]} color="#ffca6e" intensity={0} distance={14} decay={1.8} />
      <pointLight ref={light1} position={[0, 4.6, 0.3]} color="#ffd98e" intensity={0} distance={13} decay={1.8} />
      <pointLight ref={light2} position={[0, 7.0, 0.2]} color="#fff0c4" intensity={0} distance={12} decay={1.8} />
    </group>
  )
}

/**
 * 3D Parametric Glowing Particle Heart Topper (~3,500 particles):
 * Replaces the legacy metallic star. Samples a 3D pillowed parametric heart surface
 * with a bright crisp pink-white contour rim and airy translucent sparkling rose interior.
 * Blooms at TIMELINE.starStart as the golden meteor arcs converge, and integrates scanUniforms.
 */
function HeartPulseRing() {
  const ringRef = useRef<THREE.Points>(null)
  const progressRef = useRef(1.5)
  const lastPulseRef = useRef(0)

  const geometry = useMemo(() => {
    const count = 160
    const positions = new Float32Array(count * 3)
    const phases = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      const u = (i / count) * Math.PI * 2
      const sinU = Math.sin(u)
      const hx = 16 * sinU * sinU * sinU
      const hy = 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)
      const i3 = i * 3
      positions[i3] = (hx / 16) * 0.56
      positions[i3 + 1] = ((hy + 2.52) / 16) * 0.56
      positions[i3 + 2] = 0
      phases[i] = u
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    return geo
  }, [])

  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 1.5 },
      uScale: { value: 185 },
    },
    vertexShader: /* glsl */ `
      uniform float uProgress;
      uniform float uScale;
      attribute float aPhase;
      varying float vAlpha;
      void main() {
        if (uProgress >= 1.0) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          gl_PointSize = 0.0;
          vAlpha = 0.0;
          return;
        }
        float ease = 1.0 - pow(max(0.0, 1.0 - uProgress), 2.4);
        vec3 p = position * (1.0 + ease * 3.8);
        p.z += sin(aPhase * 3.0 + uProgress * 6.0) * 0.14 * ease;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        float distScale = uScale / max(1.5, -mvPosition.z);
        float fade = (1.0 - uProgress) * smoothstep(0.0, 0.08, uProgress);
        gl_PointSize = clamp((0.36 + 0.18 * fade) * distScale, 1.0, 22.0);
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
        float core = exp(-r * r * 22.0);
        float halo = exp(-r * r * 6.0) * 0.5;
        float alpha = (core + halo) * (1.0 - smoothstep(0.36, 0.5, r)) * vAlpha;
        vec3 col = mix(vec3(1.0, 0.80, 0.36), vec3(1.0, 0.99, 0.92), core) * 1.45;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [])

  useEffect(() => () => {
    geometry.dispose()
    material.dispose()
  }, [geometry, material])

  useFrame(({ gl, size }, delta) => {
    if (interactionBus.heartPulse > 0.88 && lastPulseRef.current <= 0.88) {
      progressRef.current = 0
    }
    lastPulseRef.current = interactionBus.heartPulse
    if (progressRef.current < 1.05) {
      progressRef.current += Math.min(0.05, delta) * 0.92
    }
    material.uniforms.uProgress.value = progressRef.current
    material.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
    if (ringRef.current) {
      ringRef.current.visible = progressRef.current < 1.0
    }
  })

  return <points ref={ringRef} geometry={geometry} material={material} renderOrder={6} frustumCulled={false} />
}

function ParticleHeartTopper({
  reducedMotion,
  scanUniforms,
}: {
  reducedMotion: boolean
  scanUniforms: ScanUniforms
}) {
  const groupRef = useRef<THREE.Group>(null)
  const heartPointsRef = useRef<THREE.Points>(null)
  const auraMeshRef = useRef<THREE.Mesh>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const camera = useThree((state) => state.camera)
  const [hovered, setHovered] = useState(false)
  const hoverAmt = useRef(0)

  useEffect(() => {
    if (!hovered) return
    document.body.style.cursor = 'pointer'
    return () => {
      document.body.style.cursor = 'auto'
    }
  }, [hovered])

  const geometry = useMemo(() => {
    const positions = new Float32Array(HEART_COUNT * 3)
    const scatterDirs = new Float32Array(HEART_COUNT * 3)
    const colors = new Float32Array(HEART_COUNT * 3)
    const sizes = new Float32Array(HEART_COUNT)
    const phases = new Float32Array(HEART_COUNT)
    const rims = new Float32Array(HEART_COUNT)

    const random = mulberry32(0x3500ea7)
    const rimPalette = ['#ffffff', '#fffbe6', '#ffe699', '#ffd15c'].map((h) => new THREE.Color(h))
    const bodyPalette = ['#ffd466', '#ffe394', '#f5b942', '#fff0c2'].map((h) => new THREE.Color(h))
    const tmpCol = new THREE.Color()

    const scale = 0.55
    const heartCenterYOffset = 0.14

    for (let i = 0; i < HEART_COUNT; i += 1) {
      const u = random() * Math.PI * 2
      const sinU = Math.sin(u)
      const hx = 16 * sinU * sinU * sinU
      const hy = 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)

      const nx = hx / 16
      const ny = (hy + 2.52) / 16

      const roll = random()
      let rho: number
      let zNorm: number
      let rimFlag: number

      const cleftPinch = 0.52 + 0.48 * smooth(sinU * sinU * 1.8)

      if (roll < 0.46) {
        // Bright crisp pink-white contoured heart rim (~1,610 particles)
        rho = 0.93 + random() * 0.075
        const rimDepth = Math.sqrt(Math.max(0, 1 - Math.min(0.995, rho * rho))) * 0.4 * cleftPinch
        zNorm = (random() - 0.5) * 2.0 * Math.max(0.03, rimDepth)
        rimFlag = 1.0
      } else if (roll < 0.86) {
        // 3D pillowed front & back translucent rose-pink shells (~1,400 particles)
        rho = Math.pow(random(), 0.54) * 0.93
        const zMax = Math.sqrt(Math.max(0, 1 - rho * rho)) * 0.44 * cleftPinch
        const side = random() < 0.5 ? -1 : 1
        zNorm = side * zMax * (0.8 + random() * 0.2)
        rimFlag = 0.28 * smooth((rho - 0.68) / 0.26)
      } else {
        // Airy sparkling interior crystal dust (~490 particles)
        rho = Math.pow(random(), 0.65) * 0.84
        const zMax = Math.sqrt(Math.max(0, 1 - rho * rho)) * 0.36 * cleftPinch
        zNorm = (random() - 0.5) * 2.0 * zMax
        rimFlag = 0.0
      }

      const x = nx * rho * scale
      const y = ((ny - heartCenterYOffset) * rho + heartCenterYOffset) * scale
      const z = zNorm * scale

      const i3 = i * 3
      positions[i3] = x
      positions[i3 + 1] = y
      positions[i3 + 2] = z

      const sAng = random() * Math.PI * 2
      const sRad = 0.22 + random() * 0.38
      scatterDirs[i3] = Math.cos(sAng) * sRad
      scatterDirs[i3 + 1] = (random() - 0.35) * 0.3
      scatterDirs[i3 + 2] = Math.sin(sAng) * sRad

      if (rimFlag > 0.75) {
        tmpCol.copy(rimPalette[Math.floor(random() * rimPalette.length)])
        sizes[i] = 0.22 + random() * 0.19
      } else {
        tmpCol.copy(bodyPalette[Math.floor(random() * bodyPalette.length)])
        sizes[i] = 0.19 + Math.pow(random(), 1.38) * 0.21
      }

      colors[i3] = tmpCol.r
      colors[i3 + 1] = tmpCol.g
      colors[i3 + 2] = tmpCol.b

      phases[i] = random() * Math.PI * 2
      rims[i] = rimFlag
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aScatter', new THREE.BufferAttribute(scatterDirs, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aRim', new THREE.BufferAttribute(rims, 1))
    return geo
  }, [])

  const heartMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 185 },
      uAppear: { value: 0 },
      uFlash: { value: 0 },
      uScanY: scanUniforms.uScanY,
      uScanActive: scanUniforms.uScanActive,
      uScanBand: scanUniforms.uScanBand,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uScale;
      uniform float uAppear;
      uniform float uFlash;

      attribute vec3 aScatter;
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      attribute float aRim;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRim;
      varying float vWorldY;

      void main() {
        float converge = 1.0 - uAppear;
        vec3 p = position + aScatter * (converge * converge * 0.75);
        float microJitter = (1.0 - aRim * 0.68) * 0.008;
        p.x += sin(uTime * 1.6 + aPhase * 1.9) * microJitter;
        p.y += cos(uTime * 1.4 + aPhase * 1.3) * microJitter;

        vec4 worldPos = modelMatrix * vec4(p, 1.0);
        vWorldY = worldPos.y;

        vec4 mvPosition = viewMatrix * worldPos;
        float distScale = uScale / max(1.5, -mvPosition.z);

        float twinkle = 0.5 + 0.5 * sin(uTime * (2.6 + (1.0 - aRim) * 1.6) + aPhase * 2.5);
        float glint = mix(0.24 + 0.76 * pow(twinkle, 2.2), 0.72 + 0.28 * twinkle, aRim);

        gl_PointSize = clamp(aSize * distScale * (0.74 + 0.26 * uAppear) * (1.0 + uFlash * 0.18), 1.0, 18.0);
        gl_Position = projectionMatrix * mvPosition;

        vColor = aColor;
        // Crisp bright contour rim + shimmering translucent 3D rose-pink interior
        float baseAlpha = mix(0.24, 0.40, aRim);
        vAlpha = baseAlpha * glint * uAppear * (1.0 + uFlash * 0.55);
        vRim = aRim;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uScanY;
      uniform float uScanActive;
      uniform float uScanBand;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRim;
      varying float vWorldY;

      void main() {
        if (uScanActive > 0.5 && vWorldY < uScanY) discard;

        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p);
        if (r > 0.5) discard;

        float edgeFade = 1.0 - smoothstep(0.36, 0.5, r);
        float core = exp(-r * r * 24.0);
        float halo = exp(-r * r * 6.5) * 0.38;
        float crossStar = max(
          exp(-abs(p.x) * 30.0) * exp(-abs(p.y) * 5.8),
          exp(-abs(p.y) * 30.0) * exp(-abs(p.x) * 5.8)
        ) * vRim * 0.28;

        float alpha = (core * 0.92 + halo + crossStar) * edgeFade * vAlpha;
        if (alpha < 0.005) discard;

        vec3 col = vColor * (1.02 + vRim * 0.28 + core * 0.36);

        if (uScanActive > 0.5 && uScanBand > 0.001) {
          float sDist = max(0.0, vWorldY - uScanY);
          float sEdge = exp(-sDist * 5.5) * uScanBand;
          col += vec3(1.9, 1.56, 0.94) * sEdge;
          alpha = clamp(alpha + sEdge * 0.45 * edgeFade, 0.0, 1.0);
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [scanUniforms])

  const auraMat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0 },
      uScanY: scanUniforms.uScanY,
      uScanActive: scanUniforms.uScanActive,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vWorldY;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldY = worldPos.y;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform float uScanY;
      uniform float uScanActive;
      varying vec2 vUv;
      varying float vWorldY;
      void main() {
        if (uScanActive > 0.5 && vWorldY < uScanY) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float d = length(p);
        float softHalo = exp(-d * d * 4.2) * 0.14 + exp(-d * 3.0) * 0.08;
        float fade = 1.0 - smoothstep(0.62, 1.0, d);
        float alpha = softHalo * fade * uIntensity;
        if (alpha < 0.003) discard;
        vec3 col = mix(vec3(1.0, 0.74, 0.26), vec3(1.0, 0.92, 0.68), exp(-d * 3.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }), [scanUniforms])

  useEffect(() => () => {
    geometry.dispose()
    heartMat.dispose()
    auraMat.dispose()
  }, [geometry, heartMat, auraMat])

  useFrame(({ clock, gl, size }, delta) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const since = time - TIMELINE.starStart
    const appear = smooth(since / TIMELINE.starDuration)
    const introFlash = !reducedMotion && since > 0 ? Math.exp(-since * 2.6) * 0.85 : 0
    const beatBoost = interactionBus.audioBeat * 0.14
    const clickPulse = interactionBus.heartPulse
    const flash = introFlash + clickPulse * 1.15 + beatBoost * 0.8
    hoverAmt.current += ((hovered ? 1 : 0) - hoverAmt.current) * Math.min(1, delta * 9)
    const breath = reducedMotion
      ? 1
      : 1 + Math.sin(clock.elapsedTime * 1.85) * 0.03 + beatBoost * 0.35 + clickPulse * 0.22 + hoverAmt.current * 0.08

    heartMat.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
    heartMat.uniforms.uScale.value = gl.getPixelRatio() * (size.height / 800) * 185
    heartMat.uniforms.uAppear.value = appear
    heartMat.uniforms.uFlash.value = flash
    auraMat.uniforms.uIntensity.value = appear * (1 + flash * 0.65 + hoverAmt.current * 0.35) * breath

    if (groupRef.current) {
      groupRef.current.visible = appear > 0.002
      groupRef.current.position.y = HEART_CENTER_Y + interactionBus.scatterAmount * 0.85
      groupRef.current.scale.setScalar(Math.max(0.001, (0.70 + 0.30 * appear) * (1 + introFlash * 0.1) * breath))
    }
    if (heartPointsRef.current) {
      heartPointsRef.current.rotation.y = reducedMotion
        ? 0
        : interactionBus.treeRotationY + clickPulse * Math.PI * 0.45
    }
    if (auraMeshRef.current) {
      auraMeshRef.current.quaternion.copy(camera.quaternion)
    }
    if (lightRef.current) {
      lightRef.current.intensity = 2.2 * appear * (1 + flash * 0.65)
    }
  })

  const handleHeartClick = (event: ThreeEvent<MouseEvent>) => {
    if (!interactionBus.heroReady) return
    event.stopPropagation()
    interactionBus.triggerHeartPulse()
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2
      interactionBus.emitTrailPoint({
        x: Math.cos(ang) * 0.55,
        y: HEART_CENTER_Y + Math.sin(ang) * 0.45,
        z: 0.2,
        color: 'gold',
      })
    }
  }

  return (
    <group ref={groupRef} position={[0, HEART_CENTER_Y, 0]} visible={false} scale={0.001}>
      <points ref={heartPointsRef} geometry={geometry} material={heartMat} renderOrder={5} frustumCulled={false} />
      <HeartPulseRing />
      <mesh
        onClick={handleHeartClick}
        onPointerOver={(event) => {
          if (!interactionBus.heroReady) return
          event.stopPropagation()
          setHovered(true)
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[0.92, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      <mesh ref={auraMeshRef} material={auraMat} renderOrder={4}>
        <planeGeometry args={[2.5, 2.5]} />
      </mesh>
      <pointLight ref={lightRef} color="#ffd978" intensity={0} distance={8} />
    </group>
  )
}

function TreeInteractionProxy({
  onPlaceOrnament,
}: {
  onPlaceOrnament?: (y: number, angle: number, radius: number) => void
}) {
  const downInfoRef = useRef<{
    clientX: number
    clientY: number
    downTime: number
    scattering: boolean
    timerId: number | null
  } | null>(null)
  const lastTrailAtRef = useRef(0)

  const clearLongPress = () => {
    const info = downInfoRef.current
    if (!info) return
    if (info.timerId !== null) {
      window.clearTimeout(info.timerId)
      info.timerId = null
    }
    if (info.scattering) {
      info.scattering = false
      interactionBus.setScatter(false)
      interactionBus.unlockOrbit()
    }
  }

  useEffect(() => {
    const onWindowRelease = () => {
      clearLongPress()
      downInfoRef.current = null
    }
    window.addEventListener('pointerup', onWindowRelease)
    window.addEventListener('pointercancel', onWindowRelease)
    return () => {
      window.removeEventListener('pointerup', onWindowRelease)
      window.removeEventListener('pointercancel', onWindowRelease)
      clearLongPress()
    }
  }, [])

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (!interactionBus.heroReady) return
    event.stopPropagation()

    // Cancel pending long-press if user starts orbiting/dragging
    const info = downInfoRef.current
    if (info && !info.scattering && info.timerId !== null) {
      const dx = event.clientX - info.clientX
      const dy = event.clientY - info.clientY
      if (dx * dx + dy * dy > 64) {
        window.clearTimeout(info.timerId)
        info.timerId = null
      }
    }

    interactionBus.updateTreeHover(event.point)

    const now = performance.now()
    if (now - lastTrailAtRef.current > 36) {
      lastTrailAtRef.current = now
      interactionBus.emitTrailPoint({
        x: event.point.x,
        y: event.point.y,
        z: event.point.z,
        color: interactionBus.decorateMode ? 'rose' : 'gold',
      })
      const heightRatio = THREE.MathUtils.clamp((event.point.y - TREE_BASE_Y) / TREE_HEIGHT, 0, 1)
      soundEngine.playTreeHarp(heightRatio)
    }
  }

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!interactionBus.heroReady || event.button !== 0) return
    event.stopPropagation()
    interactionBus.notifyUserInteraction()

    clearLongPress()
    const info = {
      clientX: event.clientX,
      clientY: event.clientY,
      downTime: performance.now(),
      scattering: false,
      timerId: null as number | null,
    }
    if (!interactionBus.decorateMode) {
      info.timerId = window.setTimeout(() => {
        if (downInfoRef.current !== info) return
        info.timerId = null
        info.scattering = true
        interactionBus.lockOrbit()
        interactionBus.setScatter(true)
      }, 380)
    }
    downInfoRef.current = info
  }

  const handlePointerUp = (event: ThreeEvent<PointerEvent>) => {
    if (!interactionBus.heroReady) return
    const info = downInfoRef.current
    if (!info) return
    event.stopPropagation()

    const wasScattering = info.scattering
    const dx = event.clientX - info.clientX
    const dy = event.clientY - info.clientY
    const elapsed = performance.now() - info.downTime
    clearLongPress()
    downInfoRef.current = null

    if (wasScattering || dx * dx + dy * dy > 49 || elapsed > 370) return

    const clampedY = THREE.MathUtils.clamp(event.point.y, TREE_BASE_Y + 0.55, TREE_HEIGHT - 0.55)
    const tierT = THREE.MathUtils.clamp((clampedY - TREE_BASE_Y) / TREE_HEIGHT, 0.04, 0.94)
    const worldAngle = Math.atan2(event.point.z, event.point.x)
    const angle = worldAngle + interactionBus.treeRotationY

    if (interactionBus.decorateMode && onPlaceOrnament) {
      const snapRadius = firBoughRadius(tierT) * 1.03
      onPlaceOrnament(clampedY, angle, snapRadius)
      for (let i = 0; i < 4; i += 1) {
        interactionBus.emitTrailPoint({
          x: Math.cos(worldAngle) * snapRadius,
          y: clampedY,
          z: Math.sin(worldAngle) * snapRadius,
          color: 'gold',
        })
      }
      return
    }

    interactionBus.triggerTreePulse(event.point)
    soundEngine.playTreePulse(tierT)
    for (let i = 0; i < 5; i += 1) {
      interactionBus.emitTrailPoint({
        x: event.point.x,
        y: event.point.y,
        z: event.point.z,
        color: 'gold',
      })
    }
  }

  return (
    <mesh
      position={[0, TREE_BASE_Y + TREE_HEIGHT * 0.5, 0]}
      onPointerMove={handlePointerMove}
      onPointerOut={() => interactionBus.clearTreeHover()}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <coneGeometry args={[3.05, TREE_HEIGHT, 20, 1, false]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
  )
}

export default function Tree({
  reducedMotion,
  onPlaceOrnament,
}: {
  reducedMotion: boolean
  onPlaceOrnament?: (y: number, angle: number, radius: number) => void
}) {
  const treeBodyRef = useRef<THREE.Group>(null)
  const spinSpeedRef = useRef(0)
  const skeleton = useMemo(buildFirSkeleton, [])
  const scanUniforms = useMemo<ScanUniforms>(() => ({
    uScanY: { value: SCAN_TOP_Y + 0.8 },
    uScanActive: { value: 1 },
    uScanBand: { value: 0 },
  }), [])

  const interactionUniforms = useMemo<InteractionUniforms>(() => ({
    uPointerPos: { value: new THREE.Vector3(0, -100, 0) },
    uPointerStrength: { value: 0 },
    uPulseOrigin: { value: new THREE.Vector3(0, 4.2, 0) },
    uPulseRadius: { value: 0 },
    uPulseStrength: { value: 0 },
    uScatter: { value: 0 },
    uBeat: { value: 0 },
    uRibbonSurge: { value: 0 },
  }), [])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(0.05, Math.max(0.001, delta))
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    const scan = computeScanState(time, reducedMotion)
    scanUniforms.uScanY.value = scan.scanY
    scanUniforms.uScanActive.value = scan.scanActive
    scanUniforms.uScanBand.value = scan.scanBand

    // Gentle music-box self-rotation after the opening reveal; pauses smoothly while decorating
    const spinRamp = reducedMotion ? 0 : smooth((time - TIMELINE.heroRevealStart) / 2.4)
    const targetSpeed = interactionBus.decorateMode ? 0 : (0.19 + interactionBus.audioBass * 0.06) * spinRamp
    spinSpeedRef.current += (targetSpeed - spinSpeedRef.current) * Math.min(1, dt * 3.5)
    interactionBus.treeRotationY += spinSpeedRef.current * dt

    const rotY = interactionBus.treeRotationY
    const cosR = Math.cos(rotY)
    const sinR = Math.sin(rotY)

    // Transform world-space pointer & shockwave origins into the rotating tree's local space
    const pw = interactionBus.pointerWorld
    interactionUniforms.uPointerPos.value.set(
      pw.x * cosR - pw.z * sinR,
      pw.y,
      pw.x * sinR + pw.z * cosR,
    )
    interactionUniforms.uPointerStrength.value = interactionBus.pointerActive

    const po = interactionBus.pulseOrigin
    interactionUniforms.uPulseOrigin.value.set(
      po.x * cosR - po.z * sinR,
      po.y,
      po.x * sinR + po.z * cosR,
    )
    interactionUniforms.uPulseRadius.value = interactionBus.pulseRadius
    interactionUniforms.uPulseStrength.value = interactionBus.pulseStrength
    interactionUniforms.uScatter.value = interactionBus.scatterAmount
    interactionUniforms.uBeat.value = interactionBus.audioBeat
    interactionUniforms.uRibbonSurge.value = interactionBus.ribbonSurge

    if (treeBodyRef.current) {
      treeBodyRef.current.rotation.y = rotY
      treeBodyRef.current.visible = reducedMotion || time >= TIMELINE.transformScanStart - 0.02
    }
  })

  return (
    <group>
      <group ref={treeBodyRef} visible={false}>
        <EvergreenFirVolumeLayer
          skeleton={skeleton}
          reducedMotion={reducedMotion}
          scanUniforms={scanUniforms}
          interactionUniforms={interactionUniforms}
        />
        <EvergreenFirFrostLayer
          skeleton={skeleton}
          reducedMotion={reducedMotion}
          scanUniforms={scanUniforms}
          interactionUniforms={interactionUniforms}
        />
        <GoldenSpiralRibbon
          reducedMotion={reducedMotion}
          scanUniforms={scanUniforms}
          interactionUniforms={interactionUniforms}
        />
        <FloatingStardustAndAuraLights reducedMotion={reducedMotion} scanUniforms={scanUniforms} />
        <TreeInteractionProxy onPlaceOrnament={onPlaceOrnament} />
      </group>
      <ParticleHeartTopper reducedMotion={reducedMotion} scanUniforms={scanUniforms} />
    </group>
  )
}
