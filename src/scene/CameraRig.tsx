import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { TIMELINE, smooth } from '../timeline'

const INTRO_POSITION = new THREE.Vector3(0, 4.35, 21.8)
const INTRO_TARGET = new THREE.Vector3(0, 4.35, 0)

const END_POSITION = new THREE.Vector3(0, 2.35, 22.8)
const END_TARGET = new THREE.Vector3(0, 4.25, 0)

const ORBIT_ARC_RAD = THREE.MathUtils.degToRad(10)

type Controls = { target: THREE.Vector3; update: () => void }

/**
 * Three-stage cinematic camera move scaled for the slender 8.9m golden fir tree:
 * 1. 0.0s - 3.6s: Steady front-on framing for clean 2D hand-drawn painting reveal.
 * 2. 3.6s - 6.8s: Subtle push-in on arc impact, then ~10° smooth orbital sweep as 2D turns 3D.
 * 3. 6.8s - 9.0s: Glides back to panoramic hero frame and hands back OrbitControls.
 */
export default function CameraRig({ reducedMotion }: { reducedMotion: boolean }) {
  const controls = useThree((state) => state.controls) as Controls | null
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const settled = useRef(false)
  const introPos = useRef(new THREE.Vector3())
  const arcPos = useRef(new THREE.Vector3())

  useFrame(({ clock }) => {
    if (!controls || settled.current) return

    const aspect = size.width / Math.max(1, size.height)
    const fit = Math.min(1.55, Math.max(1, 1.05 / aspect))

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
      const targetEnd = new THREE.Vector3(END_POSITION.x, END_POSITION.y, END_POSITION.z * fit)
      camera.position.lerp(targetEnd, kSettle)
      controls.target.lerp(END_TARGET, kSettle)
    }

    controls.update()
    if (kSettle >= 1) settled.current = true
  })

  return null
}
