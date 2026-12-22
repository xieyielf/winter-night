import { useEffect, useState } from 'react'
import * as THREE from 'three'

export const TREE_HEIGHT = 8.9
export const TREE_BASE_Y = -0.18
export const TIER_COUNT = 14

export const SCAN_TOP_Y = TREE_HEIGHT + 1.05
export const SCAN_BOTTOM_Y = -0.35

/**
 * Unified 4-phase clock for the hand-drawn reveal -> golden arcs ->
 * top-down 2D-to-3D transformation scan -> realistic fir hero finale (~15.5s, unhurried cinema pacing).
 */
export const TIMELINE = {
  snowStart: 0.4,
  snowDuration: 6.8,
  auroraStart: 0.5,
  auroraDuration: 5.4,

  // 0.55s - 2.15s: top yellow star & rays draw in against starry sky
  starDrawStart: 0.55,
  starDrawDuration: 1.6,
  // 1.95s - 5.25s: sage-green & cobalt-blue oil canopy + trunk draw top-down
  canopyDrawStart: 1.95,
  canopyDrawDuration: 3.3,
  // 4.85s - 6.85s: coral/vermilion/lemon ornaments pop in + greeting appears
  ornamentDrawStart: 4.85,
  ornamentDrawDuration: 2.0,

  // 6.85s - 8.75s: three golden meteor arcs swoop toward apex star & burst
  arcChargeStart: 6.85,
  arcChargeDuration: 1.9,

  // 8.75s - 12.35s: gold-white wave sweeps top-to-bottom transforming 2D -> 3D
  transformScanStart: 8.75,
  transformScanDuration: 3.6,

  // 8.65s - 9.75s: 3D golden particle heart topper ignites as arcs strike apex
  starStart: 8.65,
  starDuration: 1.1,

  // 12.35s - 15.55s: full realistic 3D tree hero reveal, fireworks & diegetic keepsake anchors
  heroRevealStart: 12.35,
  heroRevealDuration: 3.2,
  fireworkStart: 12.65,
  keepsakeStart: 13.1,
  keepsakeDuration: 1.9,

  // Greeting fades in with 2D ornaments, then surges to embossed champagne gold as wave lands
  greetingStart: 5.1,
  greetingDuration: 1.65,
  greetingGoldStart: 11.45,
  greetingGoldDuration: 1.5,

  // Camera phases (~15.55s graceful cinematic settle)
  cameraHoldEnd: 6.9,
  cameraOrbitStart: 6.9,
  cameraOrbitDuration: 5.45,
  cameraSettleStart: 12.35,
  cameraSettleDuration: 3.2,
} as const

/** Time used when the visitor prefers reduced motion: full 3D realistic tree settled. */
export const STILL_TIME = 24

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
