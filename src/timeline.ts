import { useEffect, useState } from 'react'
import * as THREE from 'three'

export const TREE_HEIGHT = 8.9
export const TREE_BASE_Y = -0.18
export const TIER_COUNT = 14

export const SCAN_TOP_Y = TREE_HEIGHT + 1.05
export const SCAN_BOTTOM_Y = -0.35

/**
 * Unified 4-phase clock for the V3 hand-drawn reveal -> golden arcs ->
 * top-down 2D-to-3D transformation scan -> realistic fir hero finale (~9.5s).
 */
export const TIMELINE = {
  snowStart: 0.3,
  snowDuration: 4.2,
  auroraStart: 0.4,
  auroraDuration: 3.2,

  // 0.00s - 0.85s: top yellow star & rays draw in against starry sky
  starDrawStart: 0.0,
  starDrawDuration: 0.85,
  // 0.75s - 2.65s: sage-green & cobalt-blue oil canopy + trunk draw top-down
  canopyDrawStart: 0.75,
  canopyDrawDuration: 1.9,
  // 2.40s - 3.55s: coral/vermilion/lemon ornaments pop in + greeting appears
  ornamentDrawStart: 2.4,
  ornamentDrawDuration: 1.15,

  // 3.55s - 4.65s: three golden meteor arcs swoop toward apex star & burst
  arcChargeStart: 3.55,
  arcChargeDuration: 1.1,

  // 4.65s - 6.75s: gold-white wave sweeps top-to-bottom transforming 2D -> 3D
  transformScanStart: 4.65,
  transformScanDuration: 2.1,

  // 4.60s - 5.20s: 3D faceted 24K topper star ignites as arcs strike apex
  starStart: 4.6,
  starDuration: 0.6,

  // 6.75s - 8.80s: full realistic 3D tree hero reveal, fireworks & keepsake card
  heroRevealStart: 6.75,
  heroRevealDuration: 2.05,
  fireworkStart: 6.95,
  keepsakeStart: 7.35,
  keepsakeDuration: 1.25,

  // Greeting fades in with 2D ornaments, then surges to 24K embossed gold as wave lands
  greetingStart: 2.55,
  greetingDuration: 1.0,
  greetingGoldStart: 6.15,
  greetingGoldDuration: 0.85,

  // Camera phases
  cameraHoldEnd: 3.6,
  cameraOrbitStart: 3.6,
  cameraOrbitDuration: 3.2,
  cameraSettleStart: 6.8,
  cameraSettleDuration: 2.2,
} as const

/** Time used when the visitor prefers reduced motion: full 3D realistic tree settled. */
export const STILL_TIME = 14

export const smooth = (value: number) => {
  const t = THREE.MathUtils.clamp(value, 0, 1)
  return t * t * (3 - 2 * t)
}

export type ScanState = {
  scanY: number
  scanActive: number
  scanBand: number
  scanProgress: number
}

/** Shared scan-wave computation so 2D cutout painting and 3D tree stay 1:1 locked. */
export function computeScanState(time: number, reducedMotion: boolean): ScanState {
  if (reducedMotion) {
    return { scanY: SCAN_BOTTOM_Y - 1.5, scanActive: 0, scanBand: 0, scanProgress: 1 }
  }
  if (time < TIMELINE.transformScanStart) {
    return { scanY: SCAN_TOP_Y + 0.8, scanActive: 1, scanBand: 0, scanProgress: 0 }
  }
  const raw = (time - TIMELINE.transformScanStart) / TIMELINE.transformScanDuration
  if (raw >= 1.12) {
    return { scanY: SCAN_BOTTOM_Y - 1.5, scanActive: 0, scanBand: 0, scanProgress: 1 }
  }
  const progress = smooth(raw)
  const scanY = THREE.MathUtils.lerp(SCAN_TOP_Y, SCAN_BOTTOM_Y, progress)
  const fadeIn = smooth(raw / 0.08)
  const fadeOut = 1 - smooth((raw - 0.96) / 0.16)
  return {
    scanY,
    scanActive: 1,
    scanBand: fadeIn * fadeOut,
    scanProgress: progress,
  }
}

export function mulberry32(seed: number) {
  let value = seed >>> 0
  return () => {
    let t = value += 0x6d2b79f5
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function usePrefersReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reducedMotion
}
