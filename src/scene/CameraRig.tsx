import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { interactionBus } from '../interaction/interactionBus'
import { TIMELINE, smooth } from '../timeline'

const INTRO_POSITION = new THREE.Vector3(0, 4.35, 21.8)
const INTRO_TARGET = new THREE.Vector3(0, 4.35, 0)

const END_POSITION = new THREE.Vector3(0, 2.35, 22.8)
const END_TARGET = new THREE.Vector3(0, 4.25, 0)

const ORBIT_ARC_RAD = THREE.MathUtils.degToRad(10)
const RESET_DURATION = 0.85

type Controls = { target: THREE.Vector3; update: () => void }

/**
 * Three-stage cinematic camera move scaled for the slender 8.9m golden fir tree,
 * plus smooth ease-out camera reset glide triggered via the Reset button or 'R' key.
 */
export default function CameraRig({ reducedMotion }: { reducedMotion: boolean }) {
  const controls = useThree((state) => state.controls) as Controls | null
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const gl = useThree((state) => state.gl)

  const settled = useRef(false)
  const introPos = useRef(new THREE.Vector3())
  const arcPos = useRef(new THREE.Vector3())
  const goalPos = useRef(new THREE.Vector3())

  const resetAnim = useRef<{
    active: boolean
    elapsed: number
    startPos: THREE.Vector3
    startTarget: THREE.Vector3
  }>({
    active: false,
    elapsed: 0,
    startPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
  })

  useEffect(() => {
    const unsub = interactionBus.onCameraReset(() => {
      settled.current = true
      resetAnim.current.active = true
      resetAnim.current.elapsed = 0
      resetAnim.current.startPos.copy(camera.position)
      if (controls) {
        resetAnim.current.startTarget.copy(controls.target)
      } else {
        resetAnim.current.startTarget.copy(END_TARGET)
      }
    })
    return unsub
  }, [camera, controls])

  // Immediately yield back to manual OrbitControls if user drags or zooms during reset glide
  useEffect(() => {
    const dom = gl.domElement
    const cancelReset = () => {
      resetAnim.current.active = false
    }
    dom.addEventListener('pointerdown', cancelReset)
    dom.addEventListener('wheel', cancelReset, { passive: true })
    return () => {
      dom.removeEventListener('pointerdown', cancelReset)
      dom.removeEventListener('wheel', cancelReset)
    }
  }, [gl])

  useFrame(({ clock }, delta) => {
    if (!controls) return

    const aspect = size.width / Math.max(1, size.height)
    const fit = Math.min(1.55, Math.max(1, 1.05 / aspect))

    if (resetAnim.current.active) {
      goalPos.current.set(END_POSITION.x, END_POSITION.y, END_POSITION.z * fit)
      if (reducedMotion) {
        camera.position.copy(goalPos.current)
        controls.target.copy(END_TARGET)
        controls.update()
        resetAnim.current.active = false
        return
      }
      resetAnim.current.elapsed += Math.min(0.05, delta)
      const t = THREE.MathUtils.clamp(resetAnim.current.elapsed / RESET_DURATION, 0, 1)
      const ease = 1 - Math.pow(1 - t, 3)
      camera.position.lerpVectors(resetAnim.current.startPos, goalPos.current, ease)
      controls.target.lerpVectors(resetAnim.current.startTarget, END_TARGET, ease)
      controls.update()
      if (t >= 1) resetAnim.current.active = false
      return
    }

    if (settled.current) return

    introPos.current.set(INTRO_POSITION.x, INTRO_POSITION.y, INTRO_POSITION.z * fit)

    if (reducedMotion) {
      camera.position.set(END_POSITION.x, END_POSITION.y, END_POSITION.z * fit)
      controls.target.copy(END_TARGET)
      controls.update()
      settled.current = true
      return
    }

    const time = clock.elapsedTime
    const kOrbit = smooth((time - TIMELINE.cameraOrbitStart) / TIMELINE.cameraOrbitDuration)
    const kSettle = smooth((time - TIMELINE.cameraSettleStart) / TIMELINE.cameraSettleDuration)

    const pushPulse = Math.sin(kOrbit * Math.PI) * 1.55
    const orbitRadius = (22.0 - pushPulse) * fit
    const azimuth = Math.sin(kOrbit * Math.PI * 0.5) * ORBIT_ARC_RAD
    arcPos.current.set(
      Math.sin(azimuth) * orbitRadius,
      THREE.MathUtils.lerp(INTRO_POSITION.y, 3.1, kOrbit),
      Math.cos(azimuth) * orbitRadius,
    )

    camera.position.lerpVectors(introPos.current, arcPos.current, kOrbit)
    controls.target.copy(INTRO_TARGET)

    if (kSettle > 0) {
      goalPos.current.set(END_POSITION.x, END_POSITION.y, END_POSITION.z * fit)
      camera.position.lerp(goalPos.current, kSettle)
      controls.target.lerp(END_TARGET, kSettle)
    }

    controls.update()
    if (kSettle >= 1) settled.current = true
  })

  return null
}
