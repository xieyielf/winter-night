import * as THREE from 'three'
import { soundEngine } from '../audio/soundEngine'

export type OrnamentKind = 'bauble' | 'heart' | 'snowflake' | 'bell'

export type PlacedOrnament = {
  id: string
  kind: OrnamentKind
  y: number
  angle: number
  radius: number
  seed: number
}

export type WishLanternItem = {
  id: string
  text: string
  createdAt: number
  orbitRadius: number
  targetY: number
  angleOffset: number
}

export type FireworkRequest = {
  position: [number, number, number]
  shape?: 'sphere' | 'heart'
  color?: string
}

export type MeteorRequest = {
  start?: [number, number, number]
  end?: [number, number, number]
  count?: number
}

export type TrailPointRequest = {
  x: number
  y: number
  z: number
  color?: 'gold' | 'ice' | 'rose'
}

const WISHES_STORAGE_KEY = 'winter-night:wishes:v1'
const ORNAMENTS_STORAGE_KEY = 'winter-night:ornaments:v1'
export const MAX_SAVED_WISHES = 16
export const MAX_SAVED_ORNAMENTS = 48

export function loadSavedWishes(): WishLanternItem[] {
  try {
    const raw = window.localStorage.getItem(WISHES_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is WishLanternItem => (
        Boolean(item)
        && typeof item.id === 'string'
        && typeof item.text === 'string'
        && typeof item.orbitRadius === 'number'
        && typeof item.targetY === 'number'
        && typeof item.angleOffset === 'number'
      ))
      .slice(-MAX_SAVED_WISHES)
  } catch {
    return []
  }
}

export function saveWishes(items: WishLanternItem[]): void {
  try {
    window.localStorage.setItem(WISHES_STORAGE_KEY, JSON.stringify(items.slice(-MAX_SAVED_WISHES)))
  } catch {
    // Ignore quota/private-mode storage errors.
  }
}

export function loadSavedOrnaments(): PlacedOrnament[] {
  try {
    const raw = window.localStorage.getItem(ORNAMENTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const validKinds = new Set<OrnamentKind>(['bauble', 'heart', 'snowflake', 'bell'])
    return parsed
      .filter((item): item is PlacedOrnament => (
        Boolean(item)
        && typeof item.id === 'string'
        && validKinds.has(item.kind)
        && typeof item.y === 'number'
        && typeof item.angle === 'number'
        && typeof item.radius === 'number'
        && typeof item.seed === 'number'
      ))
      .slice(-MAX_SAVED_ORNAMENTS)
  } catch {
    return []
  }
}

export function saveOrnaments(items: PlacedOrnament[]): void {
  try {
    window.localStorage.setItem(ORNAMENTS_STORAGE_KEY, JSON.stringify(items.slice(-MAX_SAVED_ORNAMENTS)))
  } catch {
    // Ignore quota/private-mode storage errors.
  }
}

type Listener<T> = (payload: T) => void

/**
 * 60fps mutable interaction bus for GPU shaders, particle effects and diegetic 3D
 * anchors. Keeps pointer hover, scatter physics, shockwaves and audio FFT energy
 * completely off React's render path.
 */
class InteractionBus {
  readonly pointerWorld = new THREE.Vector3(0, -100, 0)
  pointerActiveTarget = 0
  pointerActive = 0

  readonly pulseOrigin = new THREE.Vector3(0, 4.2, 0)
  pulseRadius = 0
  pulseStrength = 0

  scatterTarget = 0
  scatterAmount = 0

  heartPulse = 0
  ribbonSurge = 0

  audioBass = 0
  audioMid = 0
  audioBeat = 0

  orbitLockCount = 0
  decorateMode = false
  heroReady = false
  treeRotationY = 0

  private hasInteracted = false
  private fireworkCount = 0

  private fireworkListeners = new Set<Listener<FireworkRequest>>()
  private meteorListeners = new Set<Listener<MeteorRequest>>()
  private trailListeners = new Set<Listener<TrailPointRequest>>()
  private firstInteractionListeners = new Set<() => void>()
  private cameraResetListeners = new Set<() => void>()

  onFirework(fn: Listener<FireworkRequest>) {
    this.fireworkListeners.add(fn)
    return () => {
      this.fireworkListeners.delete(fn)
    }
  }

  onMeteor(fn: Listener<MeteorRequest>) {
    this.meteorListeners.add(fn)
    return () => {
      this.meteorListeners.delete(fn)
    }
  }

  onTrailPoint(fn: Listener<TrailPointRequest>) {
    this.trailListeners.add(fn)
    return () => {
      this.trailListeners.delete(fn)
    }
  }

  onFirstInteraction(fn: () => void) {
    if (this.hasInteracted) {
      fn()
      return () => {}
    }
    this.firstInteractionListeners.add(fn)
    return () => {
      this.firstInteractionListeners.delete(fn)
    }
  }

  onCameraReset(fn: () => void) {
    this.cameraResetListeners.add(fn)
    return () => {
      this.cameraResetListeners.delete(fn)
    }
  }

  requestCameraReset() {
    this.notifyUserInteraction()
    this.scatterTarget = 0
    this.cameraResetListeners.forEach((fn) => fn())
  }

  notifyUserInteraction() {
    soundEngine.unlockFromGesture()
    if (this.hasInteracted) return
    this.hasInteracted = true
    this.firstInteractionListeners.forEach((fn) => fn())
    this.firstInteractionListeners.clear()
  }

  updateTreeHover(point: THREE.Vector3) {
    this.pointerWorld.copy(point)
    this.pointerActiveTarget = 1
  }

  clearTreeHover() {
    this.pointerActiveTarget = 0
  }

  triggerTreePulse(origin: THREE.Vector3) {
    this.notifyUserInteraction()
    this.pulseOrigin.copy(origin)
    this.pulseRadius = 0.08
    this.pulseStrength = 1.0
    this.ribbonSurge = Math.min(1.0, this.ribbonSurge + 0.45)
  }

  triggerHeartPulse() {
    this.notifyUserInteraction()
    this.heartPulse = 1.0
    this.ribbonSurge = 1.0
    soundEngine.playHeartChime()
  }

  setScatter(active: boolean) {
    if (active) this.notifyUserInteraction()
    if ((active ? 1 : 0) !== this.scatterTarget) {
      soundEngine.playScatterWhoosh(active)
    }
    this.scatterTarget = active ? 1 : 0
  }

  lockOrbit() {
    this.orbitLockCount += 1
  }

  unlockOrbit() {
    this.orbitLockCount = Math.max(0, this.orbitLockCount - 1)
  }

  emitFirework(req: FireworkRequest) {
    this.notifyUserInteraction()
    this.fireworkCount += 1
    const shape = req.shape ?? (this.fireworkCount % 4 === 0 ? 'heart' : 'sphere')
    const payload: FireworkRequest = { ...req, shape }
    this.fireworkListeners.forEach((fn) => fn(payload))
    soundEngine.playFireworkBurst(shape === 'heart')
  }

  emitMeteor(req: MeteorRequest = {}) {
    this.notifyUserInteraction()
    this.meteorListeners.forEach((fn) => fn(req))
    soundEngine.playMeteorSweep()
  }

  emitTrailPoint(req: TrailPointRequest) {
    this.trailListeners.forEach((fn) => fn(req))
  }

  step(delta: number) {
    const dt = Math.min(0.05, Math.max(0.001, delta))

    // Smooth pointer activation on tree canopy
    const ptrRate = this.pointerActiveTarget > this.pointerActive ? 11.5 : 5.5
    this.pointerActive += (this.pointerActiveTarget - this.pointerActive) * Math.min(1, dt * ptrRate)

    // Expanding golden ripple pulse
    if (this.pulseStrength > 0.002) {
      this.pulseRadius += dt * 7.2
      this.pulseStrength *= Math.exp(-dt * 1.45)
      if (this.pulseStrength < 0.002) this.pulseStrength = 0
    }

    // Galaxy scatter spring (dreamy scatter out, silky vortex return)
    const scatterRate = this.scatterTarget > this.scatterAmount ? 2.1 : 3.2
    this.scatterAmount += (this.scatterTarget - this.scatterAmount) * Math.min(1, dt * scatterRate)
    if (Math.abs(this.scatterTarget - this.scatterAmount) < 0.0008) {
      this.scatterAmount = this.scatterTarget
    }

    // Heart topper pulse & ribbon flow boost decay
    if (this.heartPulse > 0.002) {
      this.heartPulse *= Math.exp(-dt * 1.85)
    } else {
      this.heartPulse = 0
    }

    if (this.ribbonSurge > 0.002) {
      this.ribbonSurge *= Math.exp(-dt * 1.25)
    } else {
      this.ribbonSurge = 0
    }

    // Audio FFT / synthetic music-box rhythm energy
    const energy = soundEngine.sampleEnergy(dt)
    this.audioBass = energy.bass
    this.audioMid = energy.mid
    this.audioBeat = energy.beat
  }
}

export const interactionBus = new InteractionBus()
