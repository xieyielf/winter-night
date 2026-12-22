import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { STILL_TIME, TIMELINE, TREE_BASE_Y, smooth } from '../timeline'
import { greetingTexture, paintGreetingCanvas } from '../textures'

/** Distance from the resting camera so the champagne-gold lettering keeps balanced framing. */
const DISTANCE = 8.4

/**
 * Moonlight champagne-gold "Merry Christmas" + "To: 孙晓悦" standing on the ice.
 * Refreshes CanvasTexture automatically once Ma Shan Zheng / Great Vibes /
 * Cormorant Garamond webfonts finish loading so calligraphy never falls back.
 */
export default function Greeting({ reducedMotion }: { reducedMotion: boolean }) {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const texture = useMemo(() => greetingTexture('Merry Christmas', 'To: 孙晓悦'), [])
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const size = useThree((state) => state.size)

  useEffect(() => {
    let active = true

    const refreshWhenFontsReady = async () => {
      if (!('fonts' in document)) return
      try {
        await Promise.allSettled([
          document.fonts.load('400 120px "Great Vibes"'),
          document.fonts.load('italic 500 96px "Cormorant Garamond"'),
          document.fonts.load('400 110px "Ma Shan Zheng"', '孙晓悦'),
          document.fonts.load('400 110px "LXGW WenKai TC"', '孙晓悦'),
        ])
        await document.fonts.ready
      } catch {
        // Ignore font network failures; canvas falls back gracefully.
      }
      if (!active) return
      const canvas = texture.image as HTMLCanvasElement | undefined
      if (canvas) {
        paintGreetingCanvas(canvas, 'Merry Christmas', 'To: 孙晓悦')
        texture.needsUpdate = true
      }
    }

    refreshWhenFontsReady()
    return () => {
      active = false
      texture.dispose()
    }
  }, [texture])

  const aspect = size.width / Math.max(1, size.height)
  const visibleWidth = 2 * DISTANCE * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect
  const width = Math.min(4.6, visibleWidth * 0.5)
  const height = width * (768 / 2048)

  useFrame(({ clock }) => {
    const time = reducedMotion ? STILL_TIME : clock.elapsedTime
    if (material.current) {
      if (reducedMotion) {
        material.current.opacity = 1
        material.current.color.setRGB(1.06, 1.03, 0.98)
      } else {
        const handReveal = smooth((time - TIMELINE.greetingStart) / TIMELINE.greetingDuration)
        const goldSurge = smooth((time - TIMELINE.greetingGoldStart) / TIMELINE.greetingGoldDuration)
        const flash = Math.sin(goldSurge * Math.PI) * 0.28
        material.current.opacity = handReveal * (0.76 + 0.24 * goldSurge)
        const boost = 0.88 + 0.18 * goldSurge + flash
        material.current.color.setRGB(boost, boost * 0.98, boost * 0.92)
      }
    }
    if (mesh.current) {
      mesh.current.rotation.y = Math.atan2(
        camera.position.x - mesh.current.position.x,
        camera.position.z - mesh.current.position.z,
      )
    }
  })

  return (
    <mesh ref={mesh} position={[0, TREE_BASE_Y + height / 2 + 0.04, 12.2]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial
        ref={material}
        map={texture}
        transparent
        opacity={0}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  )
}
